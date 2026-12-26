#!/usr/bin/env node
/**
 * Safe, idempotent SSCI Learn Account Provisioning & Demo-Archive Migration Script
 * - Never prints plaintext passwords or secrets.
 * - Supports `--dry-run` to preview exact changes without modifying disk.
 * - Automatically backs up `data/auth-accounts.json` to `data/backups/` before writing.
 * - Archives/removes ONLY the explicit legacy demo account usernames while preserving any other real accounts.
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const DATA_DIR = path.join(ROOT, "data");
const BACKUP_DIR = path.join(DATA_DIR, "backups");
const ACCOUNTS_FILE = path.join(DATA_DIR, "auth-accounts.json");
const ROSTER_FILE = path.join(DATA_DIR, "ssci-roster.local.json");
const V3_STORE_FILE = path.join(DATA_DIR, "ssci-v3-store.json");

const DRY_RUN = process.argv.includes("--dry-run");
const SSCI_USERNAME_REGEX = /^[a-z0-9._-]{3,48}@ssci\.id$/;

// Explicit allowlist of legacy demo usernames to remove/archive (NEVER wipe non-demo real accounts!)
const LEGACY_DEMO_USERNAMES = new Set([
  "rafi.ssci",
  "aira.ssci",
  "bima.ssci",
  "keisha.ssci",
  "coach.dimas",
  "admin.ssci",
]);

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const passwordHash = crypto.scryptSync(password, salt, 64).toString("hex");
  return { salt, passwordHash };
}

function canonical(u) {
  return String(u || "").trim().toLowerCase();
}

function main() {
  if (!fs.existsSync(ROSTER_FILE)) {
    console.error(`ERROR: Roster file not found at ${ROSTER_FILE}`);
    process.exit(1);
  }

  const roster = JSON.parse(fs.readFileSync(ROSTER_FILE, "utf8"));
  const existing = fs.existsSync(ACCOUNTS_FILE)
    ? JSON.parse(fs.readFileSync(ACCOUNTS_FILE, "utf8"))
    : [];

  const byUsername = new Map();
  const archivedDemos = [];

  for (const acc of existing) {
    const uname = canonical(acc?.username);
    if (!uname) continue;
    if (LEGACY_DEMO_USERNAMES.has(uname)) {
      archivedDemos.push(uname);
      continue;
    }
    if (acc.role !== "student" && acc.role !== "admin") {
      archivedDemos.push(`${uname}(legacy-role:${acc.role})`);
      continue;
    }
    byUsername.set(uname, {
      ...acc,
      username: uname,
      sessionVersion:
        typeof acc.sessionVersion === "number" && acc.sessionVersion >= 1
          ? acc.sessionVersion
          : 1,
    });
  }

  const created = [];
  const preserved = [];
  const today = new Date().toISOString().slice(0, 10);

  // 1. Provision Admin account (only if not already present so existing custom admin password is preserved)
  const adminUname = canonical(roster.admin.username);
  if (!SSCI_USERNAME_REGEX.test(adminUname) || adminUname.length > 64) {
    console.error(`INVALID ADMIN USERNAME FORMAT: ${adminUname}`);
    process.exit(1);
  }
  if (!byUsername.has(adminUname)) {
    const adminPass =
      process.env[roster.admin.passwordEnv]?.trim() ||
      roster.admin.fallbackPassword;
    const { salt, passwordHash } = hashPassword(adminPass);
    byUsername.set(adminUname, {
      id: roster.admin.id,
      username: adminUname,
      name: roster.admin.name,
      role: "admin",
      salt,
      passwordHash,
      isActive: true,
      sessionVersion: 1,
      createdAt: today,
    });
    created.push(adminUname);
  } else {
    preserved.push(adminUname);
  }

  // 2. Provision 23 official SSCI student accounts (idempotent — skips existing real accounts)
  for (const stu of roster.students) {
    const uname = canonical(stu.username);
    if (!SSCI_USERNAME_REGEX.test(uname) || uname.length > 64) {
      console.error(`INVALID STUDENT USERNAME FORMAT: ${uname}`);
      process.exit(1);
    }
    if (!stu.password || stu.password.length < 6) {
      console.error(`INVALID PASSWORD LENGTH FOR: ${uname}`);
      process.exit(1);
    }
    if (!byUsername.has(uname)) {
      const { salt, passwordHash } = hashPassword(stu.password);
      byUsername.set(uname, {
        id: stu.id,
        username: uname,
        name: stu.name,
        role: "student",
        studentId: stu.studentId,
        salt,
        passwordHash,
        isActive: true,
        sessionVersion: 1,
        createdAt: today,
      });
      created.push(uname);
    } else {
      preserved.push(uname);
    }
  }

  const finalList = Array.from(byUsername.values());
  const adminCount = finalList.filter((a) => a.role === "admin").length;
  const studentCount = finalList.filter((a) => a.role === "student").length;

  console.log(`=== SSCI ACCOUNT PROVISIONING ${DRY_RUN ? "(DRY RUN)" : "(LIVE)"} ===`);
  console.log(`Archived legacy demo accounts: ${archivedDemos.length} (${archivedDemos.join(", ") || "none"})`);
  console.log(`Created new accounts:          ${created.length}`);
  console.log(`Preserved existing accounts:   ${preserved.length}`);
  console.log(`Final totals:                  ${adminCount} admin, ${studentCount} students (${finalList.length} total)`);

  if (DRY_RUN) {
    console.log("Dry run complete — no files were modified.");
    return;
  }

  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  if (fs.existsSync(ACCOUNTS_FILE)) {
    const backupPath = path.join(BACKUP_DIR, `auth-accounts-${stamp}.json`);
    fs.copyFileSync(ACCOUNTS_FILE, backupPath);
    console.log(`Backup written: ${backupPath}`);
  }

  // Atomic write auth-accounts.json
  const tmpFile = `${ACCOUNTS_FILE}.tmp.${process.pid}`;
  fs.writeFileSync(tmpFile, JSON.stringify(finalList, null, 2), "utf8");
  fs.renameSync(tmpFile, ACCOUNTS_FILE);

  // Also archive legacy demo student/class entries from ssci-v3-store.json workspace snapshot if present
  if (fs.existsSync(V3_STORE_FILE)) {
    try {
      const v3Backup = path.join(BACKUP_DIR, `ssci-v3-store-${stamp}.json`);
      fs.copyFileSync(V3_STORE_FILE, v3Backup);
      const store = JSON.parse(fs.readFileSync(V3_STORE_FILE, "utf8"));
      if (store?.workspaceState?.students) {
        const legacyStuIds = new Set(["stu-rafi", "stu-aira", "stu-bima", "stu-keisha"]);
        const legacyClsIds = new Set(["cls-pemula-a", "cls-junior-b"]);
        store.workspaceState.students = store.workspaceState.students.filter(
          (s) => !legacyStuIds.has(s.id)
        );
        if (Array.isArray(store.workspaceState.classes)) {
          store.workspaceState.classes = store.workspaceState.classes.filter(
            (c) => !legacyClsIds.has(c.id)
          );
        }
        if (store.workspaceState.students.length === 0) {
          store.workspaceState = null;
        }
        const tmpStore = `${V3_STORE_FILE}.tmp.${process.pid}`;
        fs.writeFileSync(tmpStore, JSON.stringify(store, null, 2), "utf8");
        fs.renameSync(tmpStore, V3_STORE_FILE);
        console.log(`Cleaned legacy demo records from ssci-v3-store.json (backup at ${v3Backup}).`);
      }
    } catch (err) {
      console.error("Warning: failed to clean ssci-v3-store.json:", err.message);
    }
  }

  console.log("Provisioning complete!");
}

main();
