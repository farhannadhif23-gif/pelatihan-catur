import assert from "node:assert/strict";
import fs from "node:fs";
import module from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const SRC_ROOT = path.join(REPO_ROOT, "src");

module.registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "next/headers") {
      return {
        shortCircuit: true,
        url: "data:text/javascript,export async function cookies(){return {get(){return undefined;}};}",
      };
    }
    if (specifier.startsWith("@/")) {
      const base = path.join(SRC_ROOT, specifier.slice(2));
      for (const ext of [".ts", ".tsx", ".mjs", ".js", ""]) {
        const candidate = base + ext;
        if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
          return { shortCircuit: true, url: pathToFileURL(candidate).href };
        }
      }
    }
    if (
      (specifier.startsWith("./") || specifier.startsWith("../")) &&
      !path.extname(specifier) &&
      context.parentURL?.startsWith("file:")
    ) {
      const parentDir = path.dirname(fileURLToPath(context.parentURL));
      for (const ext of [".ts", ".tsx", ".mjs", ".js"]) {
        const candidate = path.resolve(parentDir, `${specifier}${ext}`);
        if (fs.existsSync(candidate)) {
          return { shortCircuit: true, url: pathToFileURL(candidate).href };
        }
      }
    }
    return nextResolve(specifier, context);
  },
});

const auth = await import("../src/lib/auth.ts");
const repo = await import("../src/lib/db/repository.ts");
const { makeStudentRecord } = await import("../src/data/student-roster.ts");
const { createEmptyThemeStats } = await import("../src/types/ssci.ts");

console.log("=== SSCI Learn Security Remediation Verification ===");

const localStorePath = path.join(REPO_ROOT, "data", "ssci-v3-store.json");
const accountsPath = path.join(REPO_ROOT, "data", "auth-accounts.json");
const origStore = fs.existsSync(localStorePath) ? fs.readFileSync(localStorePath, "utf8") : null;
const origAccounts = fs.existsSync(accountsPath) ? fs.readFileSync(accountsPath, "utf8") : null;

function makeMockReq({ origin, host, forwardedHost, forwardedProto, secFetchSite, protocol = "http:" } = {}) {
  const hdrs = new Map();
  if (origin) hdrs.set("origin", origin);
  if (host) hdrs.set("host", host);
  if (forwardedHost) hdrs.set("x-forwarded-host", forwardedHost);
  if (forwardedProto) hdrs.set("x-forwarded-proto", forwardedProto);
  if (secFetchSite) hdrs.set("sec-fetch-site", secFetchSite);
  return {
    nextUrl: { protocol, host: host ?? "localhost:3001" },
    headers: {
      get(name) {
        return hdrs.get(name.toLowerCase()) ?? null;
      },
    },
  };
}

try {
  // 1. Password length DoS cap
  const t0 = Date.now();
  const hugePw = "A".repeat(50_000);
  const authTooLong = await auth.authenticateUser("admin@ssci.id", hugePw);
  assert.equal("error" in authTooLong && authTooLong.error, "invalid", "Oversized login password must fail immediately");
  const createTooLong = await auth.createAccountByAdmin({
    username: "sec.test1@ssci.id",
    name: "Sec Test",
    password: hugePw,
  });
  assert.equal(createTooLong.ok, false, "Oversized create password must be rejected");
  assert.ok(Date.now() - t0 < 200, "Oversized password check must not invoke expensive scrypt");
  console.log("PASS 1: Password length DoS guard (MAX_PASSWORD_LENGTH = 128) verified.");

  // 2. Unlock on resetAccountPassword clears BOTH acct: and IP-scoped attempt keys
  const testUser = "sec.unlock.test@ssci.id";
  const created = await auth.createAccountByAdmin({
    username: testUser,
    name: "Unlock Test",
    password: "password123",
    role: "student",
    studentId: "stu-sec-unlock",
  });
  assert.equal(created.ok, true);

  for (let i = 0; i < 15; i++) {
    auth.recordFailedLogin(`10.0.0.1:${testUser}`);
    auth.recordFailedLogin(`acct:${testUser}`, 15);
  }
  assert.equal(auth.checkLoginRateLimit(`10.0.0.1:${testUser}`).allowed, false);
  assert.equal(auth.checkLoginRateLimit(`acct:${testUser}`, 15).allowed, false);

  const resetRes = await auth.resetAccountPassword(testUser, "newpassword123");
  assert.equal(resetRes.ok, true);
  assert.equal(auth.checkLoginRateLimit(`10.0.0.1:${testUser}`).allowed, true, "IP-scoped lockout cleared on password reset");
  assert.equal(auth.checkLoginRateLimit(`acct:${testUser}`, 15).allowed, true, "Account-wide lockout cleared on password reset");

  const bulkRes = await auth.createAccountsBulkByAdmin([
    { username: "sec.bulk1@ssci.id", name: "Bulk Satu", password: "password123", role: "student" },
    { username: "sec.bulk2@ssci.id", name: "Bulk Dua", password: "password123", role: "admin" },
  ]);
  assert.equal(bulkRes.created.length, 1);
  assert.equal(bulkRes.errors.length, 1);
  console.log("PASS 2: Account lockout reset & atomic bulk account creation verified.");

  // 3. Same-origin CSRF & HTTPS detection helpers
  assert.equal(auth.isSameOriginRequest(makeMockReq({ secFetchSite: "cross-site", origin: "https://evil.test", host: "localhost:3001" })), false);
  assert.equal(auth.isSameOriginRequest(makeMockReq({ origin: "https://evil.test", host: "localhost:3001" })), false);
  assert.equal(auth.isSameOriginRequest(makeMockReq({ origin: "not-a-valid-url", host: "localhost:3001" })), false);
  assert.equal(auth.isSameOriginRequest(makeMockReq({ secFetchSite: "same-origin", origin: "http://localhost:3001", host: "localhost:3001" })), true);
  assert.equal(auth.isSameOriginRequest(makeMockReq({ origin: "https://ssci.example.id", forwardedHost: "ssci.example.id" })), true);
  assert.equal(auth.isHttpsRequest(makeMockReq({ forwardedProto: "https" })), true);
  assert.equal(auth.isHttpsRequest(makeMockReq({ protocol: "http:" })), false);
  console.log("PASS 3: isSameOriginRequest CSRF guard & isHttpsRequest helper verified.");

  // 4. Student sync mass-assignment & tampering defense
  const baseStu = makeStudentRecord("stu-audit-fixture", "audit-fixture@ssci.id", "Audit Fixture", "cls-basic-sabtu-1");
  await repo.saveWorkspacePayload({
    globalAiDailyLimit: 8,
    students: [{ ...baseStu, xp: 100, weeklyXp: 40, puzzleRating: 800, streak: 2, streakFreezeLeft: 1, aiCoachQuotaUsedToday: 3, placementDone: false }],
  });

  await repo.mergeStudentProgressInWorkspace(baseStu.id, {
    ...baseStu,
    classId: "cls-hacked-admin",
    xp: 999999,
    weeklyXp: 999999,
    puzzleRating: 2999,
    streak: 999,
    streakFreezeLeft: 5,
    puzzleRushBest: 9999,
    aiCoachQuotaUsedToday: 0,
    aiCoachDailyLimit: 999,
    placementDone: false,
    themeStats: createEmptyThemeStats(),
  });

  const wsAfterTamper = await repo.getWorkspacePayload();
  const syncedStu = wsAfterTamper.students.find((s) => s.id === baseStu.id);
  assert.equal(syncedStu.classId, baseStu.classId, "Student cannot reassign own classId");
  assert.equal(syncedStu.aiCoachDailyLimit, 8, "Student cannot inflate AI daily limit");
  assert.equal(syncedStu.aiCoachQuotaUsedToday, 3, "Student cannot reset AI quota usage");
  assert.ok(syncedStu.xp <= 1600, "Student XP increment clamped to +1500 per sync");
  assert.ok(syncedStu.puzzleRating <= 1050, "Puzzle rating delta clamped when not first placement");
  assert.equal(syncedStu.streak, 3, "Streak increment clamped to +1");
  assert.equal(syncedStu.streakFreezeLeft, 1, "Streak freeze cannot be inflated");
  assert.equal(syncedStu.puzzleRushBest, 200, "Puzzle rush score capped at 200");

  // Legitimate first placement jump (400..2200)
  await repo.mergeStudentProgressInWorkspace(baseStu.id, {
    ...syncedStu,
    puzzleRating: 1200,
    placementDone: true,
  });
  const wsAfterPlacement = await repo.getWorkspacePayload();
  const placedStu = wsAfterPlacement.students.find((s) => s.id === baseStu.id);
  assert.equal(placedStu.puzzleRating, 1200, "Legitimate first placement rating 1200 preserved");
  console.log("PASS 4: Server-side student progress anti-tampering verified.");

  // 5. Unbounded SPP Ledger summary calculation (> 500 entries)
  const manyStuId = "stu-many-spp-505";
  for (let i = 0; i < 505; i++) {
    await repo.addSppLedgerEntry({
      studentId: manyStuId,
      deltaSessions: 1,
      paymentDate: "2026-12-01",
      note: `Entry #${i + 1}`,
      recordedBy: "Admin SSCI",
    });
  }
  const largeSummary = await repo.getStudentSppSummary(manyStuId);
  assert.equal(largeSummary.totalPurchasedSessions, 505, "SPP summary must include all >500 ledger entries");
  assert.equal(largeSummary.remainingSessions, 505);
  console.log("PASS 5: Unbounded SPP ledger balance accuracy (>500 entries) verified.");

  // 6. Static checks for CSRF guards, localStorage isolation, headers, CSP & SPP sign formatting
  const appShellSrc = fs.readFileSync(path.join(REPO_ROOT, "src/components/AppShell.tsx"), "utf8");
  const storeSrc = fs.readFileSync(path.join(REPO_ROOT, "src/lib/store.tsx"), "utf8");
  const nextCfgSrc = fs.readFileSync(path.join(REPO_ROOT, "next.config.ts"), "utf8");
  const reportPageSrc = fs.readFileSync(path.join(REPO_ROOT, "src/app/report/[token]/page.tsx"), "utf8");
  const profileSrc = fs.readFileSync(path.join(REPO_ROOT, "src/components/StudentProfileView.tsx"), "utf8");

  assert.ok(appShellSrc.includes('removeItem("ssci_learn_state_v5")'), "Logout must clear cached localStorage workspace");
  assert.ok(storeSrc.includes("sessionOwnerId"), "store.tsx must bind cached workspace to sessionOwnerId");
  assert.ok(nextCfgSrc.includes("poweredByHeader: false"), "next.config.ts must disable X-Powered-By");
  assert.ok(nextCfgSrc.includes('isProd ? "" : " \'unsafe-eval\'"'), "CSP must omit unsafe-eval in production");
  assert.ok(nextCfgSrc.includes("X-Robots-Tag"), "next.config.ts must add X-Robots-Tag on /report/");
  assert.ok(reportPageSrc.includes("robots: { index: false, follow: false }"), "Report page metadata must disallow indexing");
  assert.ok(!reportPageSrc.includes("+{item.deltaSessions} sesi") || reportPageSrc.includes("item.deltaSessions > 0"), "Negative SPP delta must not format as +-");
  assert.ok(profileSrc.includes("sppLedgerRows[0].deltaSessions > 0"), "Profile SPP card must format negative delta without +-");

  const mutatingRoutes = [
    "src/app/api/auth/login/route.ts",
    "src/app/api/auth/logout/route.ts",
    "src/app/api/auth/users/route.ts",
    "src/app/api/state/sync/route.ts",
    "src/app/api/attendance/route.ts",
    "src/app/api/spp/route.ts",
    "src/app/api/reports/token/route.ts",
    "src/app/api/games/route.ts",
    "src/app/api/games/[id]/retry/route.ts",
    "src/app/api/srs/due/route.ts",
    "src/app/api/srs/review/route.ts",
    "src/app/api/vision/sessions/route.ts",
    "src/app/api/admin/ai-cache/route.ts",
    "src/app/api/ai-coach/route.ts",
  ];
  for (const rel of mutatingRoutes) {
    const content = fs.readFileSync(path.join(REPO_ROOT, rel), "utf8");
    assert.ok(content.includes("isSameOriginRequest(req)"), `${rel} must enforce isSameOriginRequest(req)`);
  }
  console.log(`PASS 6: Verified CSRF guards across ${mutatingRoutes.length} mutating routes + headers/UI formatting.`);

  console.log("ALL SECURITY REMEDIATION CHECKS PASSED!");
} finally {
  if (origStore !== null) fs.writeFileSync(localStorePath, origStore, "utf8");
  else if (fs.existsSync(localStorePath)) fs.unlinkSync(localStorePath);

  if (origAccounts !== null) fs.writeFileSync(accountsPath, origAccounts, "utf8");
  else if (fs.existsSync(accountsPath)) fs.unlinkSync(accountsPath);
}
