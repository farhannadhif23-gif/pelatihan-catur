import assert from "node:assert/strict";
import fs from "node:fs";
import module from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Chess } from "chess.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const SRC_ROOT = path.join(REPO_ROOT, "src");

module.registerHooks({
  resolve(specifier, context, nextResolve) {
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

const repo = await import("../src/lib/db/repository.ts");
const validator = await import("../src/lib/puzzle-validator.ts");
const cur = await import("../src/data/curriculum.ts");

console.log("=== SSCI Learn Verification: Attendance, SPP, Bots, Tracks, Board Vision & Smart Alt Move ===");

// Backup real local store before running repository write tests
const localStorePath = path.join(REPO_ROOT, "data", "ssci-v3-store.json");
const hadOriginalStore = fs.existsSync(localStorePath);
const originalStoreRaw = hadOriginalStore
  ? fs.readFileSync(localStorePath, "utf8")
  : null;

try {
  // 1. SPP Ledger + Attendance Deduction + Holiday + Revision + Privacy Verification
  const testStudentId = "stu-test-verify-01";
  const testClassId = "cls-basic-sabtu-1";

  const top1 = await repo.addSppLedgerEntry({
    studentId: testStudentId,
    deltaSessions: 4,
    amountIdr: 350000,
    paymentDate: "2026-12-01",
    note: "Paket 4 Sesi Desember",
    recordedBy: "Admin SSCI",
  });
  let sum = await repo.getStudentSppSummary(testStudentId);
  assert.equal(sum.remainingSessions, 4, "Initial top-up +4 must give 4 sessions");
  assert.equal(sum.quotaState, "ok");

  // Present (-1)
  await repo.upsertClassAttendanceBatch({
    classId: testClassId,
    sessionDate: "2026-12-05",
    instructorName: "Coach Rahasia Pengganti",
    recordedBy: "Admin SSCI",
    entries: [{ studentId: testStudentId, status: "present", note: "Aktif di kelas" }],
  });
  sum = await repo.getStudentSppSummary(testStudentId);
  assert.equal(sum.remainingSessions, 3, "Present must deduct -1 SPP -> 3");

  // Excused (0)
  await repo.upsertClassAttendanceBatch({
    classId: testClassId,
    sessionDate: "2026-12-06",
    instructorName: "Coach Rahasia Pengganti",
    recordedBy: "Admin SSCI",
    entries: [{ studentId: testStudentId, status: "excused", note: "Izin lomba sekolah" }],
  });
  sum = await repo.getStudentSppSummary(testStudentId);
  assert.equal(sum.remainingSessions, 3, "Excused must NOT deduct SPP -> 3");

  // Holiday (0 - SPP intact!)
  await repo.upsertClassAttendanceBatch({
    classId: testClassId,
    sessionDate: "2026-12-12",
    instructorName: "Libur Kelas",
    recordedBy: "Admin SSCI",
    entries: [{ studentId: testStudentId, status: "holiday", note: "Libur Tanggal Merah" }],
  });
  sum = await repo.getStudentSppSummary(testStudentId);
  assert.equal(sum.remainingSessions, 3, "Holiday must NOT deduct SPP -> 3");
  assert.equal(sum.holidaySessions, 1);

  // Absent (-1)
  await repo.upsertClassAttendanceBatch({
    classId: testClassId,
    sessionDate: "2026-12-13",
    instructorName: "Coach Rahasia Pengganti",
    recordedBy: "Admin SSCI",
    entries: [{ studentId: testStudentId, status: "absent", note: "Tanpa kabar" }],
  });
  sum = await repo.getStudentSppSummary(testStudentId);
  assert.equal(sum.remainingSessions, 2, "Absent must deduct -1 SPP -> 2");

  // Revise 2026-12-13 from absent -> holiday (refunds -1 automatically!)
  await repo.upsertClassAttendanceBatch({
    classId: testClassId,
    sessionDate: "2026-12-13",
    instructorName: "Libur Kelas",
    recordedBy: "Admin SSCI",
    entries: [{ studentId: testStudentId, status: "holiday", note: "Ternyata kelas libur" }],
  });
  sum = await repo.getStudentSppSummary(testStudentId);
  assert.equal(sum.remainingSessions, 3, "Revising absent -> holiday must restore SPP to 3");
  assert.equal(sum.usedAbsentSessions, 0);

  // Verify privacy: public rows MUST strip instructorName and recordedBy
  const adminRows = await repo.listAttendanceRecords({ studentId: testStudentId });
  assert.ok(adminRows.some((r) => r.instructorName === "Coach Rahasia Pengganti"));

  const publicRows = await repo.listPublicStudentAttendance(testStudentId, 20);
  assert.ok(publicRows.length >= 4);
  for (const pr of publicRows) {
    assert.equal("instructorName" in pr, false, "Public record MUST NOT expose instructorName");
    assert.equal("recordedBy" in pr, false, "Public record MUST NOT expose recordedBy");
  }
  assert.equal(
    JSON.stringify(publicRows).includes("Coach Rahasia Pengganti"),
    false,
    "Public serialized JSON must never leak instructorName"
  );

  // Instructor session summary deduplication
  const instSum = repo.computeInstructorSummaries(adminRows);
  assert.ok(
    instSum.some((i) => i.instructorName === "Coach Rahasia Pengganti" && i.activeSessions === 2),
    "Instructor summary must count active teaching sessions accurately"
  );

  // Test delete ledger entry
  const deletedTop = await repo.deleteSppLedgerEntry(top1.id);
  assert.equal(deletedTop, true);
  sum = await repo.getStudentSppSummary(testStudentId);
  assert.equal(sum.remainingSessions, -1, "Deleting +4 top-up with 1 present used yields -1 (arrears)");
  assert.equal(sum.quotaState, "arrears");

  console.log("PASS 1: Attendance, SPP ledger, holiday refund, arrears & instructor privacy verified.");

  // 2. Smart Alternative Move Equivalence (pzl-92 screenshot test!)
  const pzl92Fen = "4r1k1/pp3ppp/8/4b3/1Q6/8/PP3PPP/4K3 b - - 0 1";
  const bd6Verdict = validator.evaluateAlternativeTacticalMove(pzl92Fen, "e5d6", "e5c3", "win");
  assert.equal(
    bd6Verdict.verdict,
    "equal_win",
    `Expected 1...Bd6+! (e5d6) to be equal_win on pzl-92, got ${bd6Verdict.verdict} (played=${bd6Verdict.playedScoreCp}, expected=${bd6Verdict.expectedScoreCp})`
  );
  const badVerdict = validator.evaluateAlternativeTacticalMove(pzl92Fen, "a7a6", "e5c3", "win");
  assert.equal(badVerdict.verdict, "wrong", "Blunder 1...a6 must still be marked wrong");
  console.log("PASS 2: Smart alternative tactical move validator verified (1...Bd6+! accepted as equal_win).");

  // 3. 10 GM & Streamer Bots ELO 400..2882 & Drill Compatibility
  assert.equal(cur.BOT_PERSONAS.length, 10, `Expected 10 bots, got ${cur.BOT_PERSONAS.length}`);
  for (let i = 1; i < cur.BOT_PERSONAS.length; i++) {
    assert.ok(
      cur.BOT_PERSONAS[i].elo >= cur.BOT_PERSONAS[i - 1].elo,
      `Bot ELO order invalid at index ${i}`
    );
  }
  assert.equal(cur.BOT_PERSONAS[0].elo, 400);
  assert.equal(cur.BOT_PERSONAS[cur.BOT_PERSONAS.length - 1].elo, 2882);
  const botIds = new Set(cur.BOT_PERSONAS.map((b) => b.id));
  for (const d of cur.SEED_DRILLS) {
    assert.ok(
      botIds.has(d.recommendedBotId),
      `Drill ${d.id} points to missing bot ${d.recommendedBotId}`
    );
  }
  console.log("PASS 3: 10 GM/Streamer bot personas (400..2882) & all 16 drills verified.");

  // 4. Advance Track Removed & 30 Lessons Redistributed
  assert.equal(cur.SEED_LESSONS.length, 30, "Must preserve all 30 lessons");
  assert.equal(
    cur.SEED_LESSONS.some((l) => l.track === "Endgame & Strategi"),
    false,
    "Advance ('Endgame & Strategi') track must be completely removed"
  );
  const preCount = cur.SEED_LESSONS.filter((l) => l.track === "Pra-Pemula").length;
  const basicCount = cur.SEED_LESSONS.filter((l) => l.track === "Pemula").length;
  const interCount = cur.SEED_LESSONS.filter((l) => l.track === "Taktik Dasar").length;
  assert.equal(preCount, 4, `Expected 4 Pra-Pemula lessons, got ${preCount}`);
  assert.equal(basicCount, 11, `Expected 11 Basic lessons, got ${basicCount}`);
  assert.equal(interCount, 15, `Expected 15 Intermediate lessons, got ${interCount}`);
  console.log(`PASS 4: 0 Advance lessons; tracks verified (Pra-Pemula=${preCount}, Basic=${basicCount}, Intermediate=${interCount}).`);

  // 5. Empty Board FEN guard (Coordinate Sprint fix)
  const emptyChess = new Chess("8/8/8/8/8/8/8/8 w - - 0 1", { skipValidation: true });
  assert.equal(emptyChess.fen(), "8/8/8/8/8/8/8/8 w - - 0 1");
  console.log("PASS 5: Empty training FEN supported without white-king error.");

  console.log("ALL VERIFICATION CHECKS PASSED!");
} finally {
  // Always restore original local store so test data never pollutes user's DB
  if (hadOriginalStore && originalStoreRaw !== null) {
    fs.writeFileSync(localStorePath, originalStoreRaw, "utf8");
  } else if (fs.existsSync(localStorePath)) {
    fs.unlinkSync(localStorePath);
  }
}
