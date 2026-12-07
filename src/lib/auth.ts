import crypto from "crypto";
import fs from "fs";
import path from "path";
import { cookies } from "next/headers";

export type AuthRole = "student" | "coach" | "admin";

export interface SessionUser {
  id: string;
  username: string;
  name: string;
  role: AuthRole;
  studentId?: string;
}

export interface SafeAccountInfo {
  id: string;
  username: string;
  name: string;
  role: AuthRole;
  studentId?: string;
  isActive: boolean;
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
  return (
    process.env.SESSION_SECRET?.trim() ||
    "ssci-learn-dev-secret-change-in-production-2026"
  );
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
  __ssciAccounts?: Map<string, StoredAccount>;
  __ssciLoginAttempts?: Map<string, { count: number; resetAt: number }>;
};

function makeSeedAccount(
  id: string,
  username: string,
  name: string,
  role: AuthRole,
  plainPassword: string,
  studentId?: string
): StoredAccount {
  const { salt, hash } = hashPassword(plainPassword, `seed-salt-${id}`);
  return {
    id,
    username: username.toLowerCase(),
    name,
    role,
    studentId,
    salt,
    passwordHash: hash,
    isActive: true,
    createdAt: "2026-12-01",
  };
}

function defaultSeeds(): StoredAccount[] {
  return [
    makeSeedAccount("usr-admin-1", "admin.ssci", "Admin SSCI", "admin", "admin2026"),
    makeSeedAccount("usr-coach-1", "coach.dimas", "Coach Dimas", "coach", "ssci2026"),
    makeSeedAccount("usr-stu-rafi", "rafi.ssci", "Rafi Pratama", "student", "catur123", "stu-rafi"),
    makeSeedAccount("usr-stu-aira", "aira.ssci", "Aira Salsabila", "student", "catur123", "stu-aira"),
    makeSeedAccount("usr-stu-bima", "bima.ssci", "Bima Nugroho", "student", "catur123", "stu-bima"),
    makeSeedAccount("usr-stu-keisha", "keisha.ssci", "Keisha Putri", "student", "catur123", "stu-keisha"),
  ];
}

function saveAccountsToDisk(map: Map<string, StoredAccount>) {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const list = Array.from(map.values());
    fs.writeFileSync(ACCOUNTS_FILE, JSON.stringify(list, null, 2), "utf8");
  } catch {
    // Ignore disk write failure in read-only environments
  }
}

function getAccountMap(): Map<string, StoredAccount> {
  if (!globalStore.__ssciAccounts) {
    const map = new Map<string, StoredAccount>();
    let loaded = false;

    try {
      if (fs.existsSync(ACCOUNTS_FILE)) {
        const raw = fs.readFileSync(ACCOUNTS_FILE, "utf8");
        const parsed = JSON.parse(raw) as StoredAccount[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          for (const acc of parsed) {
            if (acc?.username) map.set(acc.username.toLowerCase(), acc);
          }
          loaded = true;
        }
      }
    } catch {
      // Fallback to default seeds
    }

    if (!loaded) {
      for (const acc of defaultSeeds()) {
        map.set(acc.username, acc);
      }
      saveAccountsToDisk(map);
    }

    globalStore.__ssciAccounts = map;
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

export function checkLoginRateLimit(key: string): {
  allowed: boolean;
  retryAfterSec: number;
} {
  const map = getAttemptMap();
  const now = Date.now();
  const entry = map.get(key);
  if (!entry || now > entry.resetAt) {
    return { allowed: true, retryAfterSec: 0 };
  }
  if (entry.count >= MAX_ATTEMPTS) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
    };
  }
  return { allowed: true, retryAfterSec: 0 };
}

export function recordFailedLogin(key: string): number {
  const map = getAttemptMap();
  const now = Date.now();
  const entry = map.get(key);
  if (!entry || now > entry.resetAt) {
    map.set(key, { count: 1, resetAt: now + LOCK_WINDOW_MS });
    return MAX_ATTEMPTS - 1;
  }
  entry.count += 1;
  map.set(key, entry);
  return Math.max(0, MAX_ATTEMPTS - entry.count);
}

export function clearFailedLogins(key: string) {
  getAttemptMap().delete(key);
}

export function authenticateUser(
  username: string,
  password: string
): { user: SessionUser } | { error: "inactive" | "invalid" } {
  const normalized = username.trim().toLowerCase();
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
    },
  };
}

export function listAllAccounts(): SafeAccountInfo[] {
  return Array.from(getAccountMap().values()).map((acc) => ({
    id: acc.id,
    username: acc.username,
    name: acc.name,
    role: acc.role,
    studentId: acc.studentId,
    isActive: acc.isActive,
    createdAt: acc.createdAt,
  }));
}

export function createAccountByStaff(input: {
  username: string;
  name: string;
  password: string;
  role?: AuthRole;
  studentId?: string;
}): { ok: true; user: SafeAccountInfo } | { ok: false; error: string } {
  const normalized = input.username.trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,32}$/.test(normalized)) {
    return {
      ok: false,
      error:
        "Username harus 3–32 karakter (huruf kecil, angka, titik, atau garis bawah).",
    };
  }
  if (!input.name.trim()) {
    return { ok: false, error: "Nama lengkap wajib diisi." };
  }
  if (input.password.length < 6) {
    return { ok: false, error: "Password minimal 6 karakter." };
  }
  const map = getAccountMap();
  if (map.has(normalized)) {
    return { ok: false, error: `Username "${normalized}" sudah terdaftar.` };
  }

  const id = `usr-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  const { salt, hash } = hashPassword(input.password);
  const acc: StoredAccount = {
    id,
    username: normalized,
    name: input.name.trim(),
    role: input.role ?? "student",
    studentId: input.studentId,
    salt,
    passwordHash: hash,
    isActive: true,
    createdAt: new Date().toISOString().slice(0, 10),
  };
  map.set(normalized, acc);
  saveAccountsToDisk(map);
  return {
    ok: true,
    user: {
      id: acc.id,
      username: acc.username,
      name: acc.name,
      role: acc.role,
      studentId: acc.studentId,
      isActive: acc.isActive,
      createdAt: acc.createdAt,
    },
  };
}

export function resetAccountPassword(
  username: string,
  newPassword: string
): { ok: true } | { ok: false; error: string } {
  if (newPassword.length < 6) {
    return { ok: false, error: "Password baru minimal 6 karakter." };
  }
  const normalized = username.trim().toLowerCase();
  const map = getAccountMap();
  const acc = map.get(normalized);
  if (!acc) {
    return { ok: false, error: "Akun tidak ditemukan." };
  }
  const { salt, hash } = hashPassword(newPassword);
  acc.salt = salt;
  acc.passwordHash = hash;
  saveAccountsToDisk(map);
  clearFailedLogins(normalized);
  return { ok: true };
}

export function setAccountActive(
  username: string,
  isActive: boolean
): { ok: true; user: SafeAccountInfo } | { ok: false; error: string } {
  const normalized = username.trim().toLowerCase();
  const map = getAccountMap();
  const acc = map.get(normalized);
  if (!acc) {
    return { ok: false, error: "Akun tidak ditemukan." };
  }
  acc.isActive = isActive;
  saveAccountsToDisk(map);
  return {
    ok: true,
    user: {
      id: acc.id,
      username: acc.username,
      name: acc.name,
      role: acc.role,
      studentId: acc.studentId,
      isActive: acc.isActive,
      createdAt: acc.createdAt,
    },
  };
}

export function deleteAccountByAdmin(
  username: string
): { ok: true } | { ok: false; error: string } {
  const normalized = username.trim().toLowerCase();
  const map = getAccountMap();
  if (!map.has(normalized)) {
    return { ok: false, error: "Akun tidak ditemukan." };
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
    if (!parsed.user?.username) return null;
    // Live check against account registry so deactivated/deleted users are immediately logged out
    const liveAcc = getAccountMap().get(parsed.user.username.toLowerCase());
    if (!liveAcc || !liveAcc.isActive) return null;

    return {
      id: liveAcc.id,
      username: liveAcc.username,
      name: liveAcc.name,
      role: liveAcc.role,
      studentId: liveAcc.studentId,
    };
  } catch {
    return null;
  }
}

export async function getServerSession(): Promise<SessionUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  return verifySessionToken(token);
}
