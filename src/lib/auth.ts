import crypto from "crypto";
import fs from "fs";
import path from "path";
import { cookies } from "next/headers";
import type { NextRequest } from "next/server";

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

export const SESSION_COOKIE_NAME = "ssci_session";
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
    } catch {
      // ignore stat race
    }
  } catch (err) {
    try {
      if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
    } catch {
      // ignore cleanup failure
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
    } catch {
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
      } catch {
        // Allow in-memory dev bootstrap if filesystem is read-only during build
      }
    }

    globalStore.__ssciAccounts = map;
    globalStore.__ssciAccountsMtimeMs = diskMtimeMs;
  }
  return globalStore.__ssciAccounts;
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

export function clearAllFailedLoginsForUser(username: string) {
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

export function revokeUserSessions(username: string): void {
  const normalized = canonicalizeUsername(username);
  const map = getAccountMap();
  const acc = map.get(normalized);
  if (!acc) return;
  acc.sessionVersion = (acc.sessionVersion ?? 1) + 1;
  try {
    saveAccountsToDisk(map);
  } catch {
    // Allow in-memory revocation if filesystem is read-only
  }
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

export function authenticateUser(
  username: string,
  password: string
): { user: SessionUser } | { error: "inactive" | "invalid" } {
  if (!password || password.length > MAX_PASSWORD_LENGTH) {
    return { error: "invalid" };
  }
  const normalized = canonicalizeUsername(username);
  const acc = getAccountMap().get(normalized);
  if (!acc) return { error: "invalid" };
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

export function getAccountByUsername(username: string): SafeAccountInfo | null {
  const acc = getAccountMap().get(canonicalizeUsername(username));
  return acc ? toSafeAccount(acc) : null;
}

export function changeOwnPassword(
  username: string,
  currentPassword: string,
  newPassword: string
): { ok: true; sessionVersion: number } | { ok: false; error: string } {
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
  const map = getAccountMap();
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
  saveAccountsToDisk(map);
  return { ok: true, sessionVersion: acc.sessionVersion };
}

export function listAllAccounts(): SafeAccountInfo[] {
  return Array.from(getAccountMap().values()).map(toSafeAccount);
}

function addAccountToMap(
  map: Map<string, StoredAccount>,
  input: {
    username: string;
    name: string;
    password: string;
    role?: AuthRole;
    studentId?: string;
  }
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

  const id = `usr-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;
  const { salt, hash } = hashPassword(input.password);
  const acc: StoredAccount = {
    id,
    username: normalized,
    name: input.name.trim().slice(0, 80),
    role,
    studentId: role === "student" ? input.studentId : undefined,
    salt,
    passwordHash: hash,
    isActive: true,
    sessionVersion: 1,
    createdAt: new Date().toISOString().slice(0, 10),
  };
  map.set(normalized, acc);
  return { ok: true, user: toSafeAccount(acc) };
}

export function createAccountByAdmin(input: {
  username: string;
  name: string;
  password: string;
  role?: AuthRole;
  studentId?: string;
}): { ok: true; user: SafeAccountInfo } | { ok: false; error: string } {
  const map = getAccountMap();
  const res = addAccountToMap(map, input);
  if (!res.ok) return res;
  saveAccountsToDisk(map);
  return res;
}

export function createAccountsBulkByAdmin(
  items: Array<{
    username: string;
    name: string;
    password: string;
    role?: unknown;
    studentId?: string;
  }>
): { created: SafeAccountInfo[]; errors: string[] } {
  const map = getAccountMap();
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
    });
    if (res.ok) created.push(res.user);
    else errors.push(`${item.username}: ${res.error}`);
  }

  if (created.length > 0) {
    saveAccountsToDisk(map);
  }
  return { created, errors };
}

/** Backward-compatible alias */
export const createAccountByStaff = createAccountByAdmin;

export function resetAccountPassword(
  username: string,
  newPassword: string
): { ok: true } | { ok: false; error: string } {
  if (newPassword.length < 6 || newPassword.length > MAX_PASSWORD_LENGTH) {
    return {
      ok: false,
      error: `Password baru harus 6–${MAX_PASSWORD_LENGTH} karakter.`,
    };
  }
  const normalized = canonicalizeUsername(username);
  const map = getAccountMap();
  const acc = map.get(normalized);
  if (!acc) {
    return { ok: false, error: "Akun tidak ditemukan." };
  }
  const { salt, hash } = hashPassword(newPassword);
  acc.salt = salt;
  acc.passwordHash = hash;
  // Immediately invalidate all existing 30-day session cookies for this account
  acc.sessionVersion = (acc.sessionVersion ?? 1) + 1;
  saveAccountsToDisk(map);
  clearAllFailedLoginsForUser(normalized);
  return { ok: true };
}

export function setAccountActive(
  username: string,
  isActive: boolean
): { ok: true; user: SafeAccountInfo } | { ok: false; error: string } {
  const normalized = canonicalizeUsername(username);
  const map = getAccountMap();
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
  saveAccountsToDisk(map);
  return { ok: true, user: toSafeAccount(acc) };
}

export function deleteAccountByAdmin(
  username: string
): { ok: true } | { ok: false; error: string } {
  const normalized = canonicalizeUsername(username);
  const map = getAccountMap();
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
  saveAccountsToDisk(map);
  return { ok: true };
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

export function verifySessionToken(
  token: string | undefined
): SessionUser | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac("sha256", getSecret())
    .update(encoded)
    .digest("base64url");

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as SessionPayload;
    if (!parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    if (!parsed.user?.username || !parsed.user?.id) return null;

    // Live verification: bind session strictly to account ID + active status + sessionVersion!
    const liveAcc = getAccountMap().get(
      canonicalizeUsername(parsed.user.username)
    );
    if (!liveAcc || !liveAcc.isActive) return null;
    if (liveAcc.id !== parsed.user.id) return null;
    const tokenVer =
      typeof parsed.user.sessionVersion === "number"
        ? parsed.user.sessionVersion
        : 1;
    if ((liveAcc.sessionVersion ?? 1) !== tokenVer) return null;

    return {
      id: liveAcc.id,
      username: liveAcc.username,
      name: liveAcc.name,
      role: liveAcc.role,
      studentId: liveAcc.studentId,
      sessionVersion: liveAcc.sessionVersion ?? 1,
    };
  } catch {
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
  } catch {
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
export function signReportShareToken(studentId: string, ttlDays = 30): string {
  const payload = {
    sid: studentId,
    exp: Math.floor(Date.now() / 1000) + ttlDays * 86400,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSecret())
    .update("report:")
    .update(encoded)
    .digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifyReportShareToken(token: string): string | null {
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
    ) as { sid?: string; exp?: number };
    if (!parsed.sid || !parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return parsed.sid;
  } catch {
    return null;
  }
}
