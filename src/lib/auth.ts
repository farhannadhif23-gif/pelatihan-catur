import crypto from "crypto";
import fs from "fs";
import path from "path";
import { cookies } from "next/headers";
import type { NextRequest } from "next/server";
import { eq, lte, sql } from "drizzle-orm";
import { ensurePostgresTables, getDb, isPostgresConfigured } from "@/lib/db/client";
import { ssciLoginAttempts, ssciUsers, ssciWorkspaceState } from "@/lib/db/schema";
import { INITIAL_CLASSES } from "@/data/curriculum";
import { getWorkspaceStudents } from "@/lib/db/repository";
import { makeStudentRecord } from "@/data/student-roster";
import { logWarn } from "@/lib/server/errors";
import { SESSION_COOKIE_NAME, verifySessionTokenOffline } from "@/lib/session-token";

export type AuthRole = "student" | "admin";

export const ALLOWED_ROLES: readonly AuthRole[] = ["student", "admin"] as const;
export const MAX_PASSWORD_LENGTH = 128;

export function isAllowedRole(value: unknown): value is AuthRole {
  return value === "student" || value === "admin";
}

/**
 * Canonical SSCI account format: local-part (3-48 chars) + @ssci.id, total <= 64 chars.
 * Canonicalized via trim().toLowerCase() across login, creation, reset, and duplicate checks.
 */
export const SSCI_USERNAME_REGEX = /^[a-z0-9._-]{3,48}@ssci\.id$/;

export function canonicalizeUsername(raw: string): string {
  return raw.trim().toLowerCase();
}

export function isValidSsciUsername(raw: string): boolean {
  const normalized = canonicalizeUsername(raw);
  return normalized.length <= 64 && SSCI_USERNAME_REGEX.test(normalized);
}

export interface SessionUser {
  id: string;
  username: string;
  name: string;
  role: AuthRole;
  studentId?: string;
  sessionVersion: number;
}

export interface SafeAccountInfo {
  id: string;
  username: string;
  name: string;
  role: AuthRole;
  studentId?: string;
  isActive: boolean;
  sessionVersion: number;
  createdAt: string;
}

interface StoredAccount extends SafeAccountInfo {
  salt: string;
  passwordHash: string;
}

interface NewAccountInput {
  username: string;
  name: string;
  password: string;
  studentId?: string;
  age?: number;
  classId?: string;
}

type NewStudentDetails = Map<string, Pick<NewAccountInput, "age" | "classId">>;

export { SESSION_COOKIE_NAME };
export const SESSION_MAX_AGE_REMEMBER = 60 * 60 * 24 * 30; // 30 days
export const SESSION_MAX_AGE_SHORT = 60 * 60 * 24; // 24 hours

const DATA_DIR = path.join(process.cwd(), "data");
const ACCOUNTS_FILE = path.join(DATA_DIR, "auth-accounts.json");

function getSecret(): string {
  const configured = process.env.SESSION_SECRET?.trim();
  if (configured && configured.length >= 32) {
    return configured;
  }
  if (
    process.env.NODE_ENV === "production" &&
    process.env.NEXT_PHASE !== "phase-production-build"
  ) {
    throw new Error(
      "SECURITY ERROR: SESSION_SECRET env var wajib diisi minimal 32 karakter pada mode produksi."
    );
  }
  return (globalStore.__ssciDevSecret ??= crypto.randomBytes(32).toString("hex"));
}

export function hashPassword(password: string, salt?: string): {
  salt: string;
  hash: string;
} {
  const actualSalt = salt ?? crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, actualSalt, 64).toString("hex");
  return { salt: actualSalt, hash: derived };
}

const DUMMY_PASSWORD_SALT = "00".repeat(16);
const DUMMY_PASSWORD_HASH = crypto.scryptSync("ssci-dummy-password", DUMMY_PASSWORD_SALT, 64).toString("hex");

export function verifyPassword(
  password: string,
  salt: string,
  expectedHash: string
): boolean {
  const derived = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHash, "hex");
  if (derived.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(derived, expectedBuf);
}

const globalStore = globalThis as unknown as {
  __ssciDevSecret?: string;
  __ssciAccounts?: Map<string, StoredAccount>;
  __ssciAccountsMtimeMs?: number;
  __ssciLoginAttempts?: Map<string, { count: number; resetAt: number }>;
};

function makeBootstrapAdmin(initialPassword: string): StoredAccount {
  const { salt, hash } = hashPassword(initialPassword);
  return {
    id: "usr-admin-1",
    username: "admin@ssci.id",
    name: "Admin SSCI",
    role: "admin",
    salt,
    passwordHash: hash,
    isActive: true,
    sessionVersion: 1,
    createdAt: new Date().toISOString().slice(0, 10),
  };
}

function saveAccountsToDisk(map: Map<string, StoredAccount>) {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const list = Array.from(map.values());
  const tmpFile = `${ACCOUNTS_FILE}.tmp.${process.pid}.${Date.now()}.${crypto
    .randomBytes(4)
    .toString("hex")}`;
  try {
    fs.writeFileSync(tmpFile, JSON.stringify(list, null, 2), "utf8");
    fs.renameSync(tmpFile, ACCOUNTS_FILE);
    try {
      globalStore.__ssciAccountsMtimeMs = fs.statSync(ACCOUNTS_FILE).mtimeMs;
    } catch (error) {
      logWarn("ACCOUNTS_STAT_FAILED", error);
    }
  } catch (err) {
    try {
      if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
    } catch (cleanupError) {
      logWarn("ACCOUNTS_TMP_CLEANUP_FAILED", cleanupError);
    }
    throw err;
  }
}

function getAccountMap(): Map<string, StoredAccount> {
  // Auto-reload if auth-accounts.json changed on disk (e.g., after provisioning script)
  let diskMtimeMs = 0;
  const fileExists = fs.existsSync(ACCOUNTS_FILE);
  if (fileExists) {
    try {
      diskMtimeMs = fs.statSync(ACCOUNTS_FILE).mtimeMs;
    } catch (error) {
      logWarn("ACCOUNTS_STAT_FAILED", error);
      diskMtimeMs = 0;
    }
  }

  if (
    !globalStore.__ssciAccounts ||
    (fileExists &&
      diskMtimeMs > 0 &&
      globalStore.__ssciAccountsMtimeMs !== diskMtimeMs)
  ) {
    const map = new Map<string, StoredAccount>();
    let loaded = false;

    if (fileExists) {
      const raw = fs.readFileSync(ACCOUNTS_FILE, "utf8");
      const parsed = JSON.parse(raw) as StoredAccount[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        for (const acc of parsed) {
          if (!acc?.username) continue;
          // Ignore any legacy non-allowed role rather than escalating privileges silently
          if (!isAllowedRole(acc.role)) continue;
          const normalized = canonicalizeUsername(acc.username);
          map.set(normalized, {
            ...acc,
            username: normalized,
            sessionVersion:
              typeof acc.sessionVersion === "number" && acc.sessionVersion >= 1
                ? acc.sessionVersion
                : 1,
          });
        }
        loaded = map.size > 0;
      }
    }

    // Never silently re-seed demo accounts in production if registry is missing/empty
    const initialPassword = process.env.ADMIN_INITIAL_PASSWORD?.trim();
    if (!loaded && process.env.NODE_ENV !== "production" && initialPassword) {
      const admin = makeBootstrapAdmin(initialPassword);
      map.set(admin.username, admin);
      try {
        saveAccountsToDisk(map);
      } catch (error) {
        // In-memory dev bootstrap is enough when the filesystem is read-only during build
        logWarn("ACCOUNTS_BOOTSTRAP_SAVE_FAILED", error);
      }
    }

    globalStore.__ssciAccounts = map;
    globalStore.__ssciAccountsMtimeMs = diskMtimeMs;
  }
  return globalStore.__ssciAccounts;
}

function fromUserRow(row: typeof ssciUsers.$inferSelect): StoredAccount | null {
  if (!isAllowedRole(row.role) || !row.passwordHash || !row.salt) return null;
  return {
    id: row.id,
    username: row.username,
    name: row.fullName,
    role: row.role,
    studentId: row.studentId ?? undefined,
    isActive: row.isActive,
    sessionVersion: row.sessionVersion,
    createdAt: row.createdAt.toISOString().slice(0, 10),
    salt: row.salt,
    passwordHash: row.passwordHash,
  };
}

async function requireAccountDb() {
  const db = getDb();
  if (!db || !(await ensurePostgresTables())) {
    throw new Error("Penyimpanan akun produksi belum tersedia.");
  }
  return db;
}

function requiresAccountDatabase(): boolean {
  return isPostgresConfigured() || process.env.VERCEL === "1";
}

async function findAccount(username: string): Promise<StoredAccount | undefined> {
  if (!requiresAccountDatabase()) return getAccountMap().get(username);
  const db = await requireAccountDb();
  const [row] = await db.select().from(ssciUsers).where(eq(ssciUsers.username, username));
  return row ? fromUserRow(row) ?? undefined : undefined;
}

async function updateAccounts<T>(
  change: (accounts: Map<string, StoredAccount>) => T,
  newStudents?: NewStudentDetails
): Promise<T> {
  if (!requiresAccountDatabase()) {
    const original = getAccountMap();
    const accounts = new Map(Array.from(original, ([username, account]) => [username, { ...account }]));
    const result = change(accounts);
    if (!sameAccounts(original, accounts)) {
      saveAccountsToDisk(accounts);
      globalStore.__ssciAccounts = accounts;
    }
    return result;
  }

  const db = await requireAccountDb();
  return db.transaction(async (tx) => {
    // Serialize account mutations, including first-admin setup and last-admin protection.
    await tx.execute(sql`LOCK TABLE ssci_users IN SHARE ROW EXCLUSIVE MODE`);
    const rows = await tx.select().from(ssciUsers);
    const original = new Map<string, StoredAccount>();
    for (const row of rows) {
      const account = fromUserRow(row);
      if (account) original.set(account.username, account);
    }
    const accounts = new Map(Array.from(original, ([username, account]) => [username, { ...account }]));
    const result = change(accounts);
    for (const [username, account] of original) {
      if (!accounts.has(username)) await tx.delete(ssciUsers).where(eq(ssciUsers.id, account.id));
    }
    for (const [username, account] of accounts) {
      const previous = original.get(username);
      if (JSON.stringify(previous) === JSON.stringify(account)) continue;
      const values = {
        fullName: account.name,
        role: account.role,
        studentId: account.studentId ?? null,
        isActive: account.isActive,
        sessionVersion: account.sessionVersion,
        salt: account.salt,
        passwordHash: account.passwordHash,
        updatedAt: new Date(),
      };
      if (previous) {
        await tx.update(ssciUsers).set(values).where(eq(ssciUsers.id, previous.id));
      } else {
        await tx.insert(ssciUsers).values({
          ...values, id: account.id, username, createdAt: new Date(account.createdAt),
        });
      }
    }
    if (newStudents?.size) {
      await tx.insert(ssciWorkspaceState).values({ key: "main", payload: {} }).onConflictDoNothing();
      const [row] = await tx.select({ payload: ssciWorkspaceState.payload })
        .from(ssciWorkspaceState).where(eq(ssciWorkspaceState.key, "main")).for("update");
      const workspace = row.payload as Record<string, unknown>;
      const classes = Array.isArray(workspace.classes) && workspace.classes.length
        ? workspace.classes : INITIAL_CLASSES;
      const students = new Map(getWorkspaceStudents(workspace).map((student) => [student.id, student]));
      for (const [username, details] of newStudents) {
        const account = accounts.get(username);
        if (!account?.studentId || students.has(account.studentId)) continue;
        const classId = classes.find((entry) => entry.id === details.classId)?.id ?? classes[0].id;
        students.set(account.studentId, {
          ...makeStudentRecord(account.studentId, username, account.name, classId, 600),
          age: Number.isInteger(details.age) && details.age! >= 5 && details.age! <= 25 ? details.age! : 9,
          lastActive: "Baru bergabung",
          lastActiveDate: account.createdAt,
          aiCoachDailyLimit: typeof workspace.globalAiDailyLimit === "number" ? workspace.globalAiDailyLimit : 8,
        });
      }
      await tx.update(ssciWorkspaceState)
        .set({ payload: { ...workspace, students: [...students.values()] }, updatedAt: new Date() })
        .where(eq(ssciWorkspaceState.key, "main"));
    }
    return result;
  });
}

function sameAccounts(original: Map<string, StoredAccount>, accounts: Map<string, StoredAccount>): boolean {
  return original.size === accounts.size &&
    Array.from(original).every(([username, account]) =>
      JSON.stringify(account) === JSON.stringify(accounts.get(username))
    );
}

async function findLoginAccount(username: string, password: string) {
  const account = await findAccount(username);
  if (account || username !== "admin@ssci.id" || !requiresAccountDatabase()) return account;
  const initialPassword = process.env.ADMIN_INITIAL_PASSWORD?.trim();
  if (!initialPassword || initialPassword.length < 16 || initialPassword.length > MAX_PASSWORD_LENGTH) return undefined;
  const candidate = crypto.createHash("sha256").update(password).digest();
  const expected = crypto.createHash("sha256").update(initialPassword).digest();
  if (!crypto.timingSafeEqual(candidate, expected)) return undefined;
  return updateAccounts((accounts) => {
    const existing = accounts.get(username);
    if (existing || Array.from(accounts.values()).some((entry) => entry.role === "admin")) return existing;
    const admin = makeBootstrapAdmin(initialPassword);
    accounts.set(username, admin);
    return admin;
  });
}

function getAttemptMap(): Map<string, { count: number; resetAt: number }> {
  if (!globalStore.__ssciLoginAttempts) {
    globalStore.__ssciLoginAttempts = new Map();
  }
  return globalStore.__ssciLoginAttempts;
}

const MAX_ATTEMPTS = 5;
const LOCK_WINDOW_MS = 5 * 60 * 1000;
const MAX_ATTEMPT_MAP_SIZE = 5000;

function pruneAttemptMap(map: Map<string, { count: number; resetAt: number }>, now: number) {
  if (map.size < MAX_ATTEMPT_MAP_SIZE) return;
  for (const [k, v] of map.entries()) {
    if (now > v.resetAt) map.delete(k);
  }
  // If still above cap under flood, evict oldest entries
  while (map.size >= MAX_ATTEMPT_MAP_SIZE) {
    const oldestKey = map.keys().next().value;
    if (oldestKey === undefined) break;
    map.delete(oldestKey);
  }
}

export function checkLoginRateLimit(
  key: string,
  maxAttempts: number = MAX_ATTEMPTS
): {
  allowed: boolean;
  retryAfterSec: number;
} {
  const map = getAttemptMap();
  const now = Date.now();
  const entry = map.get(key);
  if (!entry || now > entry.resetAt) {
    if (entry) map.delete(key);
    return { allowed: true, retryAfterSec: 0 };
  }
  if (entry.count >= maxAttempts) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
    };
  }
  return { allowed: true, retryAfterSec: 0 };
}

export function recordFailedLogin(
  key: string,
  maxAttempts: number = MAX_ATTEMPTS,
  windowMs: number = LOCK_WINDOW_MS
): number {
  const map = getAttemptMap();
  const now = Date.now();
  pruneAttemptMap(map, now);
  const entry = map.get(key);
  if (!entry || now > entry.resetAt) {
    map.set(key, { count: 1, resetAt: now + windowMs });
    return Math.max(0, maxAttempts - 1);
  }
  entry.count += 1;
  map.set(key, entry);
  return Math.max(0, maxAttempts - entry.count);
}

export function clearFailedLogins(key: string) {
  getAttemptMap().delete(key);
}

function clearAllFailedLoginsForUser(username: string) {
  const normalized = canonicalizeUsername(username);
  const map = getAttemptMap();
  map.delete(normalized);
  map.delete(`acct:${normalized}`);
  const suffix = `:${normalized}`;
  for (const key of Array.from(map.keys())) {
    if (key.endsWith(suffix)) {
      map.delete(key);
    }
  }
}

async function clearAccountLoginAttempts(username: string) {
  if (!requiresAccountDatabase()) {
    clearAllFailedLoginsForUser(username);
    return;
  }
  const db = await requireAccountDb();
  await db.delete(ssciLoginAttempts).where(eq(ssciLoginAttempts.username, username));
}

export async function reserveLoginAttempt(
  key: string,
  username: string,
  maxAttempts = MAX_ATTEMPTS,
  windowMs = LOCK_WINDOW_MS
) {
  if (!requiresAccountDatabase()) {
    const status = checkLoginRateLimit(key, maxAttempts);
    const remaining = status.allowed ? recordFailedLogin(key, maxAttempts, windowMs) : 0;
    return { ...status, remaining };
  }

  const db = await requireAccountDb();
  const attemptKey = crypto.createHash("sha256").update(key).digest("hex");
  const expiresAt = sql`CURRENT_TIMESTAMP + ${windowMs} * INTERVAL '1 millisecond'`;
  await db.delete(ssciLoginAttempts).where(lte(ssciLoginAttempts.expiresAt, sql`CURRENT_TIMESTAMP`));
  const [entry] = await db.insert(ssciLoginAttempts)
    .values({ key: attemptKey, username, count: 1, expiresAt })
    .onConflictDoUpdate({
      target: ssciLoginAttempts.key,
      set: { count: sql`${ssciLoginAttempts.count} + 1` },
      setWhere: sql`${ssciLoginAttempts.count} < ${maxAttempts}`,
    })
    .returning({ count: ssciLoginAttempts.count });

  if (entry) return { allowed: true, remaining: maxAttempts - entry.count, retryAfterSec: 0 };
  const [locked] = await db.select({ expiresAt: ssciLoginAttempts.expiresAt })
    .from(ssciLoginAttempts).where(eq(ssciLoginAttempts.key, attemptKey));
  return {
    allowed: false,
    remaining: 0,
    retryAfterSec: Math.max(1, Math.ceil(((locked?.expiresAt.getTime() ?? Date.now()) - Date.now()) / 1000)),
  };
}

export async function clearLoginAttempt(key: string) {
  if (!requiresAccountDatabase()) {
    clearFailedLogins(key);
    return;
  }
  const db = await requireAccountDb();
  const attemptKey = crypto.createHash("sha256").update(key).digest("hex");
  await db.delete(ssciLoginAttempts).where(eq(ssciLoginAttempts.key, attemptKey));
}

export async function revokeUserSessions(username: string): Promise<void> {
  await updateAccounts((accounts) => {
    const acc = accounts.get(canonicalizeUsername(username));
    if (acc) acc.sessionVersion++;
  });
}

function toSafeAccount(acc: StoredAccount): SafeAccountInfo {
  return {
    id: acc.id,
    username: acc.username,
    name: acc.name,
    role: acc.role,
    studentId: acc.studentId,
    isActive: acc.isActive,
    sessionVersion: acc.sessionVersion ?? 1,
    createdAt: acc.createdAt,
  };
}

function countActiveAdmins(map: Map<string, StoredAccount>): number {
  let count = 0;
  for (const acc of map.values()) {
    if (acc.role === "admin" && acc.isActive) count++;
  }
  return count;
}

export async function authenticateUser(
  username: string,
  password: string
): Promise<{ user: SessionUser } | { error: "inactive" | "invalid" }> {
  if (!password || password.length > MAX_PASSWORD_LENGTH) {
    return { error: "invalid" };
  }
  const normalized = canonicalizeUsername(username);
  const acc = await findLoginAccount(normalized, password);
  if (!acc) {
    // Same scrypt cost as a real check so a missing username is not faster to reject.
    verifyPassword(password, DUMMY_PASSWORD_SALT, DUMMY_PASSWORD_HASH);
    return { error: "invalid" };
  }
  if (!verifyPassword(password, acc.salt, acc.passwordHash)) {
    return { error: "invalid" };
  }
  if (!acc.isActive) return { error: "inactive" };

  return {
    user: {
      id: acc.id,
      username: acc.username,
      name: acc.name,
      role: acc.role,
      studentId: acc.studentId,
      sessionVersion: acc.sessionVersion ?? 1,
    },
  };
}

export async function getAccountByUsername(username: string): Promise<SafeAccountInfo | null> {
  const acc = await findAccount(canonicalizeUsername(username));
  return acc ? toSafeAccount(acc) : null;
}

export async function changeOwnPassword(
  username: string,
  currentPassword: string,
  newPassword: string
): Promise<{ ok: true; sessionVersion: number } | { ok: false; error: string }> {
  if (currentPassword.length > MAX_PASSWORD_LENGTH) {
    return { ok: false, error: "Password lama tidak sesuai." };
  }
  if (newPassword.length < 6 || newPassword.length > MAX_PASSWORD_LENGTH) {
    return {
      ok: false,
      error: `Password baru harus 6–${MAX_PASSWORD_LENGTH} karakter.`,
    };
  }
  const normalized = canonicalizeUsername(username);
  return updateAccounts((map) => {
    const acc = map.get(normalized);
    if (!acc) {
      return { ok: false, error: "Akun tidak ditemukan." };
    }
    if (!verifyPassword(currentPassword, acc.salt, acc.passwordHash)) {
      return { ok: false, error: "Password lama tidak sesuai." };
    }
    const { salt, hash } = hashPassword(newPassword);
    acc.salt = salt;
    acc.passwordHash = hash;
    acc.sessionVersion = (acc.sessionVersion ?? 1) + 1;
    return { ok: true, sessionVersion: acc.sessionVersion };
  });
}

export async function listAllAccounts(): Promise<SafeAccountInfo[]> {
  if (!requiresAccountDatabase()) return Array.from(getAccountMap().values()).map(toSafeAccount);
  const db = await requireAccountDb();
  const rows = await db.select().from(ssciUsers);
  return rows.map(fromUserRow).filter((account) => account !== null).map(toSafeAccount);
}

function addAccountToMap(
  map: Map<string, StoredAccount>,
  input: NewAccountInput & { role?: AuthRole },
  newStudents: NewStudentDetails
): { ok: true; user: SafeAccountInfo } | { ok: false; error: string } {
  const normalized = canonicalizeUsername(input.username);
  if (!isValidSsciUsername(normalized)) {
    return {
      ok: false,
      error:
        "Format akun harus nama@ssci.id (3–48 karakter huruf kecil/angka/titik/strip sebelum @ssci.id, maks 64 karakter).",
    };
  }
  if (!input.name.trim()) {
    return { ok: false, error: "Nama lengkap wajib diisi." };
  }
  if (input.password.length < 6 || input.password.length > MAX_PASSWORD_LENGTH) {
    return {
      ok: false,
      error: `Password harus 6–${MAX_PASSWORD_LENGTH} karakter.`,
    };
  }
  const role = input.role ?? "student";
  if (!isAllowedRole(role)) {
    return { ok: false, error: "Role tidak valid. Hanya 'student' atau 'admin'." };
  }

  if (map.has(normalized)) {
    return { ok: false, error: `Akun "${normalized}" sudah terdaftar.` };
  }

  const id = `usr-${crypto.randomUUID()}`;
  const studentId = role === "student" ? (input.studentId || `stu-${crypto.randomUUID()}`) : undefined;
  if (studentId && Array.from(map.values()).some((account) => account.studentId === studentId)) {
    return { ok: false, error: "ID siswa sudah digunakan." };
  }
  const { salt, hash } = hashPassword(input.password);
  const acc: StoredAccount = {
    id,
    username: normalized,
    name: input.name.trim().slice(0, 80),
    role,
    studentId,
    salt,
    passwordHash: hash,
    isActive: true,
    sessionVersion: 1,
    createdAt: new Date().toISOString().slice(0, 10),
  };
  map.set(normalized, acc);
  if (studentId) newStudents.set(normalized, { age: input.age, classId: input.classId });
  return { ok: true, user: toSafeAccount(acc) };
}

export async function createAccountByAdmin(
  input: NewAccountInput & { role?: AuthRole }
): Promise<{ ok: true; user: SafeAccountInfo } | { ok: false; error: string }> {
  const newStudents: NewStudentDetails = new Map();
  return updateAccounts((map) => addAccountToMap(map, input, newStudents), newStudents);
}

export async function createAccountsBulkByAdmin(
  items: Array<NewAccountInput & { role?: unknown }>
): Promise<{ created: SafeAccountInfo[]; errors: string[] }> {
  const newStudents: NewStudentDetails = new Map();
  return updateAccounts((map) => {
    const created: SafeAccountInfo[] = [];
    const errors: string[] = [];

    for (const item of items.slice(0, 100)) {
      if (item.role !== undefined && item.role !== "student") {
        errors.push(
          `${item.username}: Impor massal hanya diizinkan untuk role 'student'.`
        );
        continue;
      }
      const res = addAccountToMap(map, {
        username: item.username ?? "",
        name: item.name ?? "",
        password: item.password ?? "",
        role: "student",
        studentId: item.studentId,
        age: item.age,
        classId: item.classId,
      }, newStudents);
      if (res.ok) created.push(res.user);
      else errors.push(`${item.username}: ${res.error}`);
    }
    return { created, errors };
  }, newStudents);
}

/** Backward-compatible alias */
export const createAccountByStaff = createAccountByAdmin;

export async function resetAccountPassword(
  username: string,
  newPassword: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (newPassword.length < 6 || newPassword.length > MAX_PASSWORD_LENGTH) {
    return {
      ok: false,
      error: `Password baru harus 6–${MAX_PASSWORD_LENGTH} karakter.`,
    };
  }
  const normalized = canonicalizeUsername(username);
  const result = await updateAccounts<{ ok: true } | { ok: false; error: string }>((map) => {
    const acc = map.get(normalized);
    if (!acc) {
      return { ok: false, error: "Akun tidak ditemukan." };
    }
    const { salt, hash } = hashPassword(newPassword);
    acc.salt = salt;
    acc.passwordHash = hash;
    // Immediately invalidate all existing 30-day session cookies for this account
    acc.sessionVersion = (acc.sessionVersion ?? 1) + 1;
    return { ok: true };
  });
  if (result.ok) await clearAccountLoginAttempts(normalized);
  return result;
}

export async function setAccountActive(
  username: string,
  isActive: boolean
): Promise<{ ok: true; user: SafeAccountInfo } | { ok: false; error: string }> {
  const normalized = canonicalizeUsername(username);
  return updateAccounts((map) => {
    const acc = map.get(normalized);
    if (!acc) {
      return { ok: false, error: "Akun tidak ditemukan." };
    }
    if (!isActive && acc.role === "admin" && acc.isActive && countActiveAdmins(map) <= 1) {
      return {
        ok: false,
        error: "Tidak dapat menonaktifkan Admin aktif terakhir.",
      };
    }
    acc.isActive = isActive;
    if (!isActive) {
      acc.sessionVersion = (acc.sessionVersion ?? 1) + 1;
    }
    return { ok: true, user: toSafeAccount(acc) };
  });
}

export async function deleteAccountByAdmin(
  username: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const normalized = canonicalizeUsername(username);
  return updateAccounts((map) => {
    const acc = map.get(normalized);
    if (!acc) {
      return { ok: false, error: "Akun tidak ditemukan." };
    }
    if (acc.role === "admin" && acc.isActive && countActiveAdmins(map) <= 1) {
      return {
        ok: false,
        error: "Tidak dapat menghapus Admin aktif terakhir.",
      };
    }
    map.delete(normalized);
    return { ok: true };
  });
}

interface SessionPayload {
  user: SessionUser;
  exp: number;
}

export function signSessionToken(
  user: SessionUser,
  rememberMe: boolean
): {
  token: string;
  maxAge: number;
} {
  const maxAge = rememberMe ? SESSION_MAX_AGE_REMEMBER : SESSION_MAX_AGE_SHORT;
  const payload: SessionPayload = {
    user,
    exp: Math.floor(Date.now() / 1000) + maxAge,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSecret())
    .update(encoded)
    .digest("base64url");
  return { token: `${encoded}.${sig}`, maxAge };
}

export async function verifySessionToken(
  token: string | undefined
): Promise<SessionUser | null> {
  // Signature + expiry, the same check middleware runs before this live lookup.
  const claimed = await verifySessionTokenOffline(token, getSecret());
  if (!claimed) return null;

  try {
    // Live verification: bind session strictly to account ID + active status + sessionVersion!
    const liveAcc = await findAccount(canonicalizeUsername(claimed.username));
    if (!liveAcc || !liveAcc.isActive) return null;
    if (liveAcc.id !== claimed.id) return null;
    if ((liveAcc.sessionVersion ?? 1) !== claimed.sessionVersion) return null;

    return {
      id: liveAcc.id,
      username: liveAcc.username,
      name: liveAcc.name,
      role: liveAcc.role,
      studentId: liveAcc.studentId,
      sessionVersion: liveAcc.sessionVersion ?? 1,
    };
  } catch (error) {
    logWarn("SESSION_TOKEN_INVALID", error);
    return null;
  }
}

export function isHttpsRequest(req: NextRequest): boolean {
  const forwardedProto = req.headers
    .get("x-forwarded-proto")
    ?.split(",")[0]
    ?.trim()
    ?.toLowerCase();
  return req.nextUrl.protocol === "https:" || forwardedProto === "https";
}

export function isSameOriginRequest(req: NextRequest): boolean {
  const secFetchSite = req.headers.get("sec-fetch-site")?.trim().toLowerCase();
  if (secFetchSite === "cross-site") {
    return false;
  }

  const origin = req.headers.get("origin")?.trim();
  if (!origin) {
    return true;
  }

  let originUrl: URL;
  try {
    originUrl = new URL(origin);
  } catch (error) {
    logWarn("ORIGIN_HEADER_INVALID", error);
    return false;
  }

  const expectedHost =
    req.headers.get("x-forwarded-host")?.split(",")[0]?.trim() ||
    req.headers.get("host")?.trim() ||
    req.nextUrl.host;
  if (!expectedHost) {
    return false;
  }

  return originUrl.host.toLowerCase() === expectedHost.toLowerCase();
}

export async function getServerSession(): Promise<SessionUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  return verifySessionToken(token);
}

/** HMAC-signed read-only share token for Parent Weekly Progress Report (/report/[token]) */
export function signReportShareToken(studentId: string, ttlDays = 30, version = 1): string {
  const payload = {
    sid: studentId,
    exp: Math.floor(Date.now() / 1000) + ttlDays * 86400,
    ver: version,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSecret())
    .update("report:")
    .update(encoded)
    .digest("base64url");
  return `${encoded}.${sig}`;
}

export function readReportShareToken(
  token: string
): { studentId: string; version: number } | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expected = crypto
    .createHmac("sha256", getSecret())
    .update("report:")
    .update(encoded)
    .digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as { sid?: string; exp?: number; ver?: number };
    if (!parsed.sid || !parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    const version = Number.isInteger(parsed.ver) && (parsed.ver ?? 0) > 0 ? parsed.ver! : 1;
    return { studentId: parsed.sid, version };
  } catch (error) {
    logWarn("REPORT_TOKEN_INVALID", error);
    return null;
  }
}

export function verifyReportShareToken(token: string): string | null {
  return readReportShareToken(token)?.studentId ?? null;
}
