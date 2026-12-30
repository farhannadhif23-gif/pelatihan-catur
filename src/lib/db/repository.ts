import crypto from "crypto";
import fs from "fs";
import path from "path";
import { and, desc, eq, gte, inArray, isNull, lt, lte, sql } from "drizzle-orm";
import {
  ensurePostgresTables,
  getDb,
  isPostgresConfigured,
  StoreUnavailableError,
} from "@/lib/db/client";
import {
  ssciAiCache,
  ssciAiUsageDaily,
  ssciAttendance,
  ssciGames,
  ssciSppLedger,
  ssciSrsCards,
  ssciUsers,
  ssciVisionSessions,
  ssciWorkspaceState,
} from "@/lib/db/schema";
import { INITIAL_STUDENTS } from "@/data/student-roster";
import { todayWibIso } from "@/lib/security";
import { defaultAttendanceDateRange } from "@/lib/attendance-range";
import { summarizeGame, type AnalyzedGameSummary } from "@/lib/game-summary";
import { logError, logWarn } from "@/lib/server/errors";
import {
  createEmptyThemeStats,
  type AiCacheStats,
  type AnalyzedGameRecord,
  type AttendanceRecord,
  type AttendanceStatus,
  type CoachRadarStudentSummary,
  type GameReviewPly,
  type InstructorSessionSummary,
  type PublicAttendanceRecord,
  type PuzzleTheme,
  type SppLedgerEntry,
  type SrsCard,
  type StudentRecord,
  type StudentSppSummary,
  type VisionMode,
  type VisionSessionRecord,
} from "@/types/ssci";

const DATA_DIR = path.join(process.cwd(), "data");
const LOCAL_DB_FILE = path.join(DATA_DIR, "ssci-v3-store.json");

export interface CachedAiResponse {
  headline: string;
  explanation: string;
  tip: string;
  provider: string;
}

interface LocalAiCacheEntry {
  cacheKey: string;
  contextType: string;
  fen: string;
  moveUci: string;
  response: CachedAiResponse;
  hitCount: number;
  createdAt: string;
  lastUsedAt: string;
  expiresAt: string;
}

interface LocalDbStore {
  workspaceState: Record<string, unknown> | null;
  games: AnalyzedGameRecord[];
  srsCards: SrsCard[];
  visionSessions: VisionSessionRecord[];
  aiCache: Record<string, LocalAiCacheEntry>;
  aiUsageDaily: Record<string, number>;
  attendanceRecords: AttendanceRecord[];
  sppLedger: SppLedgerEntry[];
  reportTokenVersions: Record<string, number>;
}

const EMPTY_LOCAL_STORE: LocalDbStore = {
  workspaceState: null,
  games: [],
  srsCards: [],
  visionSessions: [],
  aiCache: {},
  aiUsageDaily: {},
  attendanceRecords: [],
  sppLedger: [],
  reportTokenVersions: {},
};

export const AI_CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const AI_CACHE_MAX_ROWS = 500;
export const MAX_GAMES_PER_STUDENT = 150;
export const MAX_VISION_SESSIONS_PER_STUDENT = 300;
export const MAX_GAMES_PER_STUDENT_PER_DAY = 20;

const globalStore = globalThis as unknown as {
  __ssciLocalV3Db?: LocalDbStore;
};

function readLocalStore(): LocalDbStore {
  if (!globalStore.__ssciLocalV3Db) {
    try {
      if (fs.existsSync(LOCAL_DB_FILE)) {
        const parsed = JSON.parse(
          fs.readFileSync(LOCAL_DB_FILE, "utf8")
        ) as Partial<LocalDbStore>;
        globalStore.__ssciLocalV3Db = {
          workspaceState: parsed.workspaceState ?? null,
          games: Array.isArray(parsed.games) ? parsed.games : [],
          srsCards: Array.isArray(parsed.srsCards) ? parsed.srsCards : [],
          visionSessions: Array.isArray(parsed.visionSessions)
            ? parsed.visionSessions
            : [],
          aiCache: parsed.aiCache && typeof parsed.aiCache === "object" ? parsed.aiCache : {},
          aiUsageDaily:
            parsed.aiUsageDaily && typeof parsed.aiUsageDaily === "object"
              ? parsed.aiUsageDaily
              : {},
          attendanceRecords: Array.isArray(parsed.attendanceRecords)
            ? parsed.attendanceRecords
            : [],
          sppLedger: Array.isArray(parsed.sppLedger) ? parsed.sppLedger : [],
          reportTokenVersions:
            parsed.reportTokenVersions && typeof parsed.reportTokenVersions === "object"
              ? parsed.reportTokenVersions
              : {},
        };
      } else {
        globalStore.__ssciLocalV3Db = structuredClone(EMPTY_LOCAL_STORE);
      }
    } catch (error) {
      logError("LOCAL_STORE_READ_FAILED", error);
      globalStore.__ssciLocalV3Db = structuredClone(EMPTY_LOCAL_STORE);
    }
  }
  return globalStore.__ssciLocalV3Db;
}

function persistLocalStore(throwOnError = false) {
  const tmpFile = `${LOCAL_DB_FILE}.${process.pid}.${Date.now()}.${crypto
    .randomBytes(4)
    .toString("hex")}.tmp`;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(tmpFile, JSON.stringify(readLocalStore(), null, 2), "utf8");
    fs.renameSync(tmpFile, LOCAL_DB_FILE);
  } catch (error) {
    try {
      if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
    } catch (cleanupError) {
      logWarn("LOCAL_STORE_TMP_CLEANUP_FAILED", cleanupError);
    }
    if (throwOnError) throw error;
  }
}

/** Apply a mutation to the local store and persist it; a failed write rolls the mutation back. */
function mutateLocalStore<T>(mutate: (store: LocalDbStore) => T): T {
  const store = readLocalStore();
  const snapshot = structuredClone(store);
  const result = mutate(store);
  try {
    persistLocalStore(true);
  } catch (error) {
    // Restore in place so the globalThis cache keeps its identity.
    Object.assign(store, snapshot);
    throw error;
  }
  return result;
}

export function getStorageMode(): "postgresql" | "local-server-json" {
  return isPostgresConfigured() ? "postgresql" : "local-server-json";
}

/**
 * Resolve the backend for one repository call. With DATABASE_URL set, PostgreSQL is
 * mandatory: an unreachable database throws instead of silently using the local JSON
 * file, which would hide payments and attendance recorded during an outage.
 */
async function shouldUsePostgres(): Promise<boolean> {
  if (!isPostgresConfigured()) return false;
  if (await ensurePostgresTables()) return true;
  throw new StoreUnavailableError();
}

// ================= LEITNER 4-STAGE SRS SCHEDULE (1 -> 3 -> 7 -> 14 DAYS) =================
export const SRS_STAGE_INTERVAL_DAYS: Record<1 | 2 | 3 | 4, number> = {
  1: 1,
  2: 3,
  3: 7,
  4: 14,
};

export function computeNextSrsState(
  card: Pick<SrsCard, "stage" | "cleanStreak" | "status">,
  solvedCleanly: boolean,
  usedHint: boolean,
  now = new Date()
): {
  stage: 1 | 2 | 3 | 4;
  cleanStreak: number;
  status: "learning" | "mastered";
  nextReviewAt: string;
} {
  const passedClean = solvedCleanly && !usedHint;
  let nextStage: 1 | 2 | 3 | 4 = card.stage;
  let nextStreak = card.cleanStreak;
  let nextStatus: "learning" | "mastered" = card.status;

  if (passedClean) {
    nextStreak = card.cleanStreak + 1;
    if (card.stage === 1) nextStage = 2;
    else if (card.stage === 2) nextStage = 3;
    else if (card.stage === 3) nextStage = 4;
    else {
      nextStage = 4;
    }

    // Mastered once the student passes cleanly 2x in a row AND reaches stage >= 3 (or finishes stage 4)
    if (nextStreak >= 2 && (card.stage >= 2 || nextStage === 4)) {
      if (card.stage === 4 || nextStreak >= 2) {
        nextStatus = "mastered";
      }
    }
  } else {
    nextStreak = 0;
    nextStatus = "learning";
    nextStage = card.stage >= 3 ? 2 : 1;
  }

  const days = SRS_STAGE_INTERVAL_DAYS[nextStage];
  const nextDate = new Date(now.getTime() + days * 24 * 60 * 60 * 1000);

  return {
    stage: nextStage,
    cleanStreak: nextStreak,
    status: nextStatus,
    nextReviewAt: nextDate.toISOString(),
  };
}

// ================= WORKSPACE STATE SYNC =================
export async function getWorkspacePayload(): Promise<Record<string, unknown> | null> {
  if (await shouldUsePostgres()) {
    const db = getDb()!;
    const rows = await db
      .select()
      .from(ssciWorkspaceState)
      .where(eq(ssciWorkspaceState.key, "main"))
      .limit(1);
    return (rows[0]?.payload as Record<string, unknown>) ?? null;
  }
  return readLocalStore().workspaceState;
}

export function getWorkspaceStudents(payload: Record<string, unknown> | null): StudentRecord[] {
  if (Array.isArray(payload?.students) && payload.students.length > 0) {
    return payload.students as StudentRecord[];
  }
  if (process.env.NODE_ENV === "production") return [];
  return INITIAL_STUDENTS;
}

function isVoided(row: { voidedAt?: string | null }): boolean {
  return Boolean(row.voidedAt);
}

function pruneNewestPerStudent<T extends { studentId: string }>(rows: T[], cap: number): T[] {
  const counts = new Map<string, number>();
  const kept: T[] = [];
  for (const row of rows) {
    const used = counts.get(row.studentId) ?? 0;
    if (used >= cap) continue;
    counts.set(row.studentId, used + 1);
    kept.push(row);
  }
  return kept;
}

async function updateWorkspacePayload(
  update: (current: Record<string, unknown>) => Record<string, unknown>
): Promise<void> {
  const clean = (current: Record<string, unknown>) => {
    const next = { ...update(current) };
    delete next.soundMuted;
    delete next.ttsEnabled;
    return next;
  };

  if (await shouldUsePostgres()) {
    await getDb()!.transaction(async (tx) => {
      await tx.insert(ssciWorkspaceState).values({ key: "main", payload: {} }).onConflictDoNothing();
      const [row] = await tx.select({ payload: ssciWorkspaceState.payload })
        .from(ssciWorkspaceState).where(eq(ssciWorkspaceState.key, "main")).for("update");
      await tx.update(ssciWorkspaceState)
        .set({ payload: clean((row.payload as Record<string, unknown>) ?? {}), updatedAt: new Date() })
        .where(eq(ssciWorkspaceState.key, "main"));
    });
    return;
  }

  const store = readLocalStore();
  const previous = store.workspaceState;
  store.workspaceState = clean(previous ?? {});
  try {
    persistLocalStore(true);
  } catch (error) {
    store.workspaceState = previous;
    throw error;
  }
}

export async function saveWorkspacePayload(payload: Record<string, unknown>): Promise<void> {
  await updateWorkspacePayload(() => payload);
}

function clampInt(
  value: unknown,
  min: number,
  max: number,
  fallback: number
): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function sanitizeStringList(raw: unknown, maxItems: number): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string") continue;
    const trimmed = item.trim().slice(0, 80);
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
    if (out.length >= maxItems) break;
  }
  return out;
}

function sanitizeStudentProgressRecord(
  studentId: string,
  existingStu: StudentRecord | undefined,
  incoming: StudentRecord,
  safeLimit: number
): StudentRecord {
  const baseXp = existingStu?.xp ?? 0;
  const baseWeeklyXp = existingStu?.weeklyXp ?? 0;
  const baseStreak = existingStu?.streak ?? 0;
  const baseRating = existingStu?.puzzleRating ?? 600;
  const baseFreeze = existingStu?.streakFreezeLeft ?? 2;
  const baseRushBest = existingStu?.puzzleRushBest ?? 0;

  const safeXp = clampInt(incoming.xp, 0, Math.min(500_000, baseXp + 1500), baseXp);
  const safeWeeklyXp = clampInt(
    incoming.weeklyXp,
    0,
    Math.min(500_000, baseWeeklyXp + 1500),
    baseWeeklyXp
  );
  const safeStreak = clampInt(incoming.streak, 0, Math.min(3650, baseStreak + 1), baseStreak);
  const safeLongestStreak = Math.max(existingStu?.longestStreak ?? 0, safeStreak);
  const safeFreeze = clampInt(incoming.streakFreezeLeft, 0, Math.min(5, baseFreeze), baseFreeze);

  const isFirstPlacement = !existingStu?.placementDone && incoming.placementDone === true;
  const safeRating = isFirstPlacement
    ? clampInt(incoming.puzzleRating, 400, 2200, baseRating)
    : clampInt(
        incoming.puzzleRating,
        Math.max(100, baseRating - 250),
        Math.min(3000, baseRating + 250),
        baseRating
      );

  const safeRushBest = clampInt(incoming.puzzleRushBest, baseRushBest, 200, baseRushBest);

  const completedLessons: StudentRecord["completedLessons"] = {};
  if (incoming.completedLessons && typeof incoming.completedLessons === "object") {
    for (const [k, v] of Object.entries(incoming.completedLessons)) {
      if (Object.keys(completedLessons).length >= 200) break;
      const key = k.trim().slice(0, 80);
      if (!key || !v || typeof v !== "object") continue;
      completedLessons[key] = {
        stars: clampInt(v.stars, 1, 3, 1),
        completedAt:
          typeof v.completedAt === "string"
            ? v.completedAt.trim().slice(0, 40)
            : todayWibIso(),
      };
    }
  }

  const puzzleStars: Record<string, number> = {};
  if (incoming.puzzleStars && typeof incoming.puzzleStars === "object") {
    for (const [k, v] of Object.entries(incoming.puzzleStars)) {
      if (Object.keys(puzzleStars).length >= 2000) break;
      const key = k.trim().slice(0, 80);
      if (!key) continue;
      puzzleStars[key] = clampInt(v, 1, 3, 1);
    }
  }

  const sparringWins: Record<string, number> = {};
  if (incoming.sparringWins && typeof incoming.sparringWins === "object") {
    for (const [k, v] of Object.entries(incoming.sparringWins)) {
      if (Object.keys(sparringWins).length >= 50) break;
      const key = k.trim().slice(0, 80);
      if (!key) continue;
      sparringWins[key] = clampInt(v, 0, 10_000, 0);
    }
  }

  const themeStats = createEmptyThemeStats();
  if (incoming.themeStats && typeof incoming.themeStats === "object") {
    for (const theme of Object.keys(themeStats) as PuzzleTheme[]) {
      const entry = incoming.themeStats[theme];
      if (!entry || typeof entry !== "object") continue;
      const attempts = clampInt(entry.attempts, 0, 50_000, 0);
      const solved = clampInt(entry.solved, 0, attempts, 0);
      themeStats[theme] = { attempts, solved };
    }
  }

  const assignmentProgress: StudentRecord["assignmentProgress"] = {};
  if (incoming.assignmentProgress && typeof incoming.assignmentProgress === "object") {
    for (const [k, v] of Object.entries(incoming.assignmentProgress)) {
      if (Object.keys(assignmentProgress).length >= 200) break;
      const key = k.trim().slice(0, 80);
      if (!key || !v || typeof v !== "object") continue;
      assignmentProgress[key] = {
        lessonDone: Boolean(v.lessonDone),
        puzzlesDone: clampInt(v.puzzlesDone, 0, 1000, 0),
        ...(Array.isArray(v.solvedPuzzleIds)
          ? { solvedPuzzleIds: sanitizeStringList(v.solvedPuzzleIds, 500) }
          : {}),
        drillDone: Boolean(v.drillDone),
        ...(typeof v.srsDone === "number"
          ? { srsDone: clampInt(v.srsDone, 0, 1000, 0) }
          : {}),
        ...(typeof v.retryBlundersDone === "number"
          ? { retryBlundersDone: clampInt(v.retryBlundersDone, 0, 1000, 0) }
          : {}),
        ...(typeof v.visionBestScore === "number"
          ? { visionBestScore: clampInt(v.visionBestScore, 0, 500, 0) }
          : {}),
        completed: Boolean(v.completed),
      };
    }
  }

  const rawDate =
    typeof incoming.lastActiveDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(incoming.lastActiveDate.trim())
      ? incoming.lastActiveDate.trim()
      : existingStu?.lastActiveDate;

  const rawLastActive =
    typeof incoming.lastActive === "string" && incoming.lastActive.trim()
      ? incoming.lastActive.trim().slice(0, 40)
      : existingStu?.lastActive ?? "Hari ini";

  return {
    id: studentId,
    username: existingStu?.username ?? String(incoming.username ?? "").trim().slice(0, 64),
    name: existingStu?.name ?? String(incoming.name ?? "Siswa SSCI").trim().slice(0, 80),
    age: existingStu?.age ?? clampInt(incoming.age, 4, 99, 10),
    classId: existingStu?.classId ?? String(incoming.classId ?? "cls-pemula").trim().slice(0, 64),
    xp: safeXp,
    weeklyXp: safeWeeklyXp,
    streak: safeStreak,
    longestStreak: safeLongestStreak,
    streakFreezeLeft: safeFreeze,
    puzzleRating: safeRating,
    lastActive: rawLastActive,
    ...(rawDate ? { lastActiveDate: rawDate } : {}),
    completedLessons,
    solvedPuzzleIds: sanitizeStringList(incoming.solvedPuzzleIds, 2000),
    puzzleStars,
    completedDrillIds: sanitizeStringList(incoming.completedDrillIds, 200),
    sparringWins,
    placementDone: Boolean(existingStu?.placementDone || incoming.placementDone),
    puzzleRushBest: safeRushBest,
    themeStats,
    assignmentProgress,
    earnedBadgeIds: sanitizeStringList(incoming.earnedBadgeIds, 100),
    aiCoachQuotaUsedToday: existingStu?.aiCoachQuotaUsedToday ?? 0,
    aiCoachDailyLimit: safeLimit,
  };
}

/**
 * Safe atomic slice merge for students: a student may ONLY update their OWN progress record,
 * preventing unauthorized overwrite of school puzzles, lessons, classes, AI quota, or other students.
 */
export async function mergeStudentProgressInWorkspace(
  studentId: string,
  studentRecord: StudentRecord
): Promise<void> {
  await updateWorkspacePayload((existing) => {
    const currentStudents = getWorkspaceStudents(existing);
    const existingStudent = currentStudents.find((student) => student.id === studentId);
    const safeLimit = typeof existing.globalAiDailyLimit === "number"
      ? existing.globalAiDailyLimit
      : existingStudent?.aiCoachDailyLimit ?? 8;
    const updated = sanitizeStudentProgressRecord(studentId, existingStudent, studentRecord, safeLimit);
    return {
      ...existing,
      students: existingStudent
        ? currentStudents.map((student) => student.id === studentId ? updated : student)
        : [...currentStudents, updated],
    };
  });
}

export async function mergeStaffWorkspaceUpdate(
  role: "admin",
  patch: Record<string, unknown>
): Promise<void> {
  await updateWorkspacePayload((existing) => {
    const next = { ...existing };
    const workspaceKeys = ["lessons", "puzzles", "archivedLessonIds", "archivedPuzzleIds", "assignments"];
    const adminKeys = ["classes", "coaches", "globalAiDailyLimit", "auditLogs"];
    for (const key of role === "admin" ? [...workspaceKeys, ...adminKeys] : workspaceKeys) {
      if (patch[key] !== undefined) next[key] = patch[key];
    }

    const changes = patch.studentChanges as {
      upserts?: Partial<StudentRecord>[];
      deletedIds?: string[];
    } | undefined;
    if (changes && Array.isArray(changes.upserts) && Array.isArray(changes.deletedIds)) {
      const students = new Map(getWorkspaceStudents(existing).map((student) => [student.id, student]));
      for (const id of changes.deletedIds) students.delete(id);
      for (const update of changes.upserts) {
        if (!update?.id) continue;
        const previous = students.get(update.id);
        students.set(update.id, previous ? { ...previous, ...update } : update as StudentRecord);
      }
      next.students = [...students.values()];
    } else if (Array.isArray(patch.students)) {
      next.students = patch.students;
    }
    return next;
  });
}

export function clampAiDailyLimit(raw: unknown): number {
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return Math.max(1, Math.min(50, Math.round(raw)));
  }
  return 8;
}

/** Server-enforced global daily AI Coach quota (clamped 1..50) */
export async function getGlobalAiDailyLimit(): Promise<number> {
  const ws = await getWorkspacePayload();
  return clampAiDailyLimit(ws?.globalAiDailyLimit);
}

export async function getAiQuotaStatus(
  userId: string,
  todayIso: string | undefined = todayWibIso(),
  knownLimit?: number
): Promise<{ used: number; limit: number; remaining: number; date: string }> {
  const day = todayIso || todayWibIso();
  const limit = knownLimit === undefined ? await getGlobalAiDailyLimit() : clampAiDailyLimit(knownLimit);
  const key = `${userId}:${day}`;
  let used = 0;

  if (await shouldUsePostgres()) {
    const db = getDb()!;
    const rows = await db
      .select()
      .from(ssciAiUsageDaily)
      .where(eq(ssciAiUsageDaily.usageKey, key))
      .limit(1);
    used = rows[0]?.count ?? 0;
  } else {
    used = readLocalStore().aiUsageDaily[key] ?? 0;
  }

  return { used, limit, remaining: Math.max(0, limit - used), date: day };
}

/**
 * Consume 1 unit of a user's daily AI Coach quota (keyed by Asia/Jakarta YYYY-MM-DD).
 * Automatically resets at 00:00 WIB every day.
 * Atomic in PostgreSQL via conditional ON CONFLICT WHERE count < limit (prevents TOCTOU races).
 */
export async function consumeServerAiQuota(
  userId: string,
  todayIso: string = todayWibIso()
): Promise<{ allowed: boolean; used: number; limit: number; remaining: number; date: string }> {
  const limit = await getGlobalAiDailyLimit();
  const key = `${userId}:${todayIso}`;

  if (await shouldUsePostgres()) {
    const db = getDb()!;
    const rows = await db
      .insert(ssciAiUsageDaily)
      .values({
        usageKey: key,
        userId,
        usageDate: todayIso,
        count: 1,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: ssciAiUsageDaily.usageKey,
        set: {
          count: sql`${ssciAiUsageDaily.count} + 1`,
          updatedAt: new Date(),
        },
        setWhere: sql`${ssciAiUsageDaily.count} < ${limit}`,
      })
      .returning({ count: ssciAiUsageDaily.count });

    if (rows.length === 0) {
      const current = await getAiQuotaStatus(userId, todayIso);
      return { allowed: false, ...current };
    }

    const nextUsed = rows[0].count;
    return {
      allowed: true,
      used: nextUsed,
      limit,
      remaining: Math.max(0, limit - nextUsed),
      date: todayIso,
    };
  }

  const store = readLocalStore();
  const currentUsed = store.aiUsageDaily[key] ?? 0;
  if (currentUsed >= limit) {
    return {
      allowed: false,
      used: currentUsed,
      limit,
      remaining: 0,
      date: todayIso,
    };
  }
  const nextUsed = currentUsed + 1;
  store.aiUsageDaily[key] = nextUsed;
  persistLocalStore();

  return {
    allowed: true,
    used: nextUsed,
    limit,
    remaining: Math.max(0, limit - nextUsed),
    date: todayIso,
  };
}

/** Give one quota unit back when a provider call fails after the unit was consumed. */
export async function refundServerAiQuota(
  userId: string,
  todayIso: string = todayWibIso()
): Promise<void> {
  const key = `${userId}:${todayIso}`;
  if (await shouldUsePostgres()) {
    const db = getDb()!;
    await db
      .update(ssciAiUsageDaily)
      .set({
        count: sql`GREATEST(${ssciAiUsageDaily.count} - 1, 0)`,
        updatedAt: new Date(),
      })
      .where(eq(ssciAiUsageDaily.usageKey, key));
    return;
  }
  mutateLocalStore((store) => {
    store.aiUsageDaily[key] = Math.max(0, (store.aiUsageDaily[key] ?? 0) - 1);
  });
}

// ================= SRS CARDS =================
export interface UpsertSrsCardInput {
  studentId: string;
  sourceType: "curriculum_puzzle" | "game_blunder";
  sourceId?: string;
  sourceLabel: string;
  theme: PuzzleTheme | "blunder";
  fen: string;
  solutionMoves: string[];
  orientation: "white" | "black";
  hint: string;
  explanation: string;
  /** Default: immediately reviewable (or due in 1 day for newly scheduled; we set due now so kids can practice right away if desired, or track nextReviewAt) */
  dueImmediately?: boolean;
}

function normalizeFenKey(fen: string): string {
  const parts = fen.trim().split(/\s+/);
  return parts.slice(0, 4).join(" ");
}

const MAX_SRS_CARDS_PER_STUDENT = 300;

/** Enforced in the repository so every call path (route, game save) shares one cap. */
export class SrsCardLimitError extends Error {
  readonly code = "SRS_CARD_LIMIT_REACHED";
  constructor() {
    super(`Batas maksimal ${MAX_SRS_CARDS_PER_STUDENT} kartu SRS per siswa telah tercapai.`);
    this.name = "SrsCardLimitError";
  }
}

export async function upsertSrsCard(input: UpsertSrsCardInput): Promise<SrsCard> {
  const now = new Date();
  const nextReview = input.dueImmediately
    ? now
    : new Date(now.getTime() + 24 * 60 * 60 * 1000);
  const fenKey = normalizeFenKey(input.fen);
  const reset = {
    stage: 1 as const,
    cleanStreak: 0,
    status: "learning" as const,
    nextReviewAt: nextReview,
    sourceLabel: input.sourceLabel,
  };

  if (await shouldUsePostgres()) {
    const db = getDb()!;
    // Match on the normalized position (first 4 FEN fields), exactly like the local store.
    const studentCards = await db
      .select()
      .from(ssciSrsCards)
      .where(eq(ssciSrsCards.studentId, input.studentId));
    const existing = studentCards.find((row) => normalizeFenKey(row.fen) === fenKey);

    if (existing) {
      const updated = await db
        .update(ssciSrsCards)
        .set(reset)
        .where(eq(ssciSrsCards.id, existing.id))
        .returning();
      return mapDbSrsCard(updated[0]);
    }

    if (studentCards.length >= MAX_SRS_CARDS_PER_STUDENT) throw new SrsCardLimitError();

    const id = `srs-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    // Two concurrent requests for the same position: the unique index absorbs the loser.
    const inserted = await db
      .insert(ssciSrsCards)
      .values({
        id,
        studentId: input.studentId,
        sourceType: input.sourceType,
        sourceId: input.sourceId ?? null,
        theme: input.theme,
        fen: input.fen,
        solutionMovesJson: input.solutionMoves,
        orientation: input.orientation,
        hint: input.hint,
        explanation: input.explanation,
        ...reset,
      })
      .onConflictDoNothing({ target: [ssciSrsCards.studentId, ssciSrsCards.fen] })
      .returning();
    if (inserted[0]) return mapDbSrsCard(inserted[0]);

    const [twin] = await db
      .select()
      .from(ssciSrsCards)
      .where(
        and(
          eq(ssciSrsCards.studentId, input.studentId),
          eq(ssciSrsCards.fen, input.fen)
        )
      )
      .limit(1);
    // The conflict target is (student_id, fen), so a missing twin means the winning row went
    // away in between. That is not the card limit; never report it as one.
    if (!twin) throw new Error("SRS_CARD_CONFLICT_UNRESOLVED");
    const updated = await db
      .update(ssciSrsCards)
      .set(reset)
      .where(eq(ssciSrsCards.id, twin.id))
      .returning();
    return mapDbSrsCard(updated[0]);
  }

  const store = readLocalStore();
  const idx = store.srsCards.findIndex(
    (c) => c.studentId === input.studentId && normalizeFenKey(c.fen) === fenKey
  );
  const studentCardCount = store.srsCards.filter((c) => c.studentId === input.studentId).length;
  if (idx < 0 && studentCardCount >= MAX_SRS_CARDS_PER_STUDENT) throw new SrsCardLimitError();

  if (idx >= 0) {
    let updated: SrsCard | undefined;
    mutateLocalStore((current) => {
      updated = { ...current.srsCards[idx], ...reset, nextReviewAt: nextReview.toISOString() };
      current.srsCards[idx] = updated;
    });
    return updated!;
  }

  const created: SrsCard = {
    id: `srs-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    studentId: input.studentId,
    sourceType: input.sourceType,
    sourceId: input.sourceId,
    sourceLabel: input.sourceLabel,
    theme: input.theme,
    fen: input.fen,
    solutionMoves: input.solutionMoves,
    orientation: input.orientation,
    hint: input.hint,
    explanation: input.explanation,
    stage: 1,
    cleanStreak: 0,
    status: "learning",
    nextReviewAt: nextReview.toISOString(),
    createdAt: now.toISOString(),
  };
  mutateLocalStore((current) => {
    current.srsCards.unshift(created);
  });
  return created;
}

function mapDbSrsCard(row: typeof ssciSrsCards.$inferSelect): SrsCard {
  return {
    id: row.id,
    studentId: row.studentId,
    sourceType: row.sourceType as SrsCard["sourceType"],
    sourceId: row.sourceId ?? undefined,
    sourceLabel: row.sourceLabel,
    theme: row.theme as SrsCard["theme"],
    fen: row.fen,
    solutionMoves: row.solutionMovesJson,
    orientation: row.orientation as "white" | "black",
    hint: row.hint,
    explanation: row.explanation,
    stage: Math.min(4, Math.max(1, row.stage)) as 1 | 2 | 3 | 4,
    cleanStreak: row.cleanStreak,
    status: row.status as "learning" | "mastered",
    nextReviewAt: row.nextReviewAt.toISOString(),
    lastReviewedAt: row.lastReviewedAt?.toISOString(),
    createdAt: row.createdAt.toISOString(),
  };
}

export async function listSrsCards(studentId?: string): Promise<SrsCard[]> {
  if (await shouldUsePostgres()) {
    const db = getDb()!;
    const rows = studentId
      ? await db
          .select()
          .from(ssciSrsCards)
          .where(eq(ssciSrsCards.studentId, studentId))
          .orderBy(desc(ssciSrsCards.createdAt))
      : await db.select().from(ssciSrsCards).orderBy(desc(ssciSrsCards.createdAt));
    return rows.map(mapDbSrsCard);
  }
  const all = readLocalStore().srsCards;
  return studentId ? all.filter((c) => c.studentId === studentId) : all;
}

export async function reviewSrsCard(
  cardId: string,
  studentId: string,
  solvedCleanly: boolean,
  usedHint: boolean,
  expectedLastReviewedAt?: string | null
): Promise<SrsCard | null> {
  const now = new Date();

  if (await shouldUsePostgres()) {
    const db = getDb()!;
    const rows = await db
      .select()
      .from(ssciSrsCards)
      .where(and(eq(ssciSrsCards.id, cardId), eq(ssciSrsCards.studentId, studentId)))
      .limit(1);
    if (!rows[0]) return null;
    const current = mapDbSrsCard(rows[0]);
    if (expectedLastReviewedAt !== undefined && (current.lastReviewedAt ?? null) !== expectedLastReviewedAt) return current;
    const next = computeNextSrsState(current, solvedCleanly, usedHint, now);
    const updated = await db
      .update(ssciSrsCards)
      .set({
        stage: next.stage,
        cleanStreak: next.cleanStreak,
        status: next.status,
        nextReviewAt: new Date(next.nextReviewAt),
        lastReviewedAt: now,
      })
      .where(and(
        eq(ssciSrsCards.id, cardId),
        rows[0].lastReviewedAt
          ? eq(ssciSrsCards.lastReviewedAt, rows[0].lastReviewedAt)
          : isNull(ssciSrsCards.lastReviewedAt)
      ))
      .returning();
    if (updated[0]) return mapDbSrsCard(updated[0]);
    const [latest] = await db.select().from(ssciSrsCards)
      .where(and(eq(ssciSrsCards.id, cardId), eq(ssciSrsCards.studentId, studentId))).limit(1);
    return latest ? mapDbSrsCard(latest) : null;
  }

  const store = readLocalStore();
  const idx = store.srsCards.findIndex(
    (c) => c.id === cardId && c.studentId === studentId
  );
  if (idx < 0) return null;
  const current = store.srsCards[idx];
  if (expectedLastReviewedAt !== undefined && (current.lastReviewedAt ?? null) !== expectedLastReviewedAt) return current;
  const next = computeNextSrsState(current, solvedCleanly, usedHint, now);
  const updated: SrsCard = {
    ...current,
    stage: next.stage,
    cleanStreak: next.cleanStreak,
    status: next.status,
    nextReviewAt: next.nextReviewAt,
    lastReviewedAt: now.toISOString(),
  };
  store.srsCards[idx] = updated;
  try {
    persistLocalStore(true);
  } catch (error) {
    store.srsCards[idx] = current;
    throw error;
  }
  return updated;
}

// ================= ANALYZED GAMES & RETRY BLUNDER =================
export async function saveAnalyzedGame(
  input: Omit<AnalyzedGameRecord, "id" | "createdAt">,
  requestId?: string
): Promise<{ game: AnalyzedGameRecord; srsCardsCreated: number }> {
  const id = requestId
    ? `game-${crypto.createHash("sha256").update(JSON.stringify([input.studentId, requestId])).digest("hex")}`
    : `game-${crypto.randomUUID()}`;
  const now = new Date();
  let game: AnalyzedGameRecord = {
    ...input,
    id,
    createdAt: now.toISOString(),
  };

  let isNew = true;
  if (await shouldUsePostgres()) {
    const db = getDb()!;
    const inserted = await db.insert(ssciGames).values({
      id,
      studentId: game.studentId,
      source: game.source,
      opponentName: game.opponentName,
      botLevel: game.botLevel ?? null,
      playerColor: game.playerColor,
      result: game.result,
      pgn: game.pgn,
      accuracyWhite: game.accuracyWhite,
      accuracyBlack: game.accuracyBlack,
      playerAccuracy: game.playerAccuracy,
      blunderCount: game.blunderCount,
      mistakeCount: game.mistakeCount,
      inaccuracyCount: game.inaccuracyCount,
      brilliantCount: game.brilliantCount,
      bestCount: game.bestCount,
      pliesJson: game.plies,
      createdAt: now,
    }).onConflictDoNothing().returning();
    if (!inserted.length) {
      isNew = false;
      const [saved] = await db.select().from(ssciGames).where(eq(ssciGames.id, id)).limit(1);
      if (!saved) throw new Error("Saved game unavailable");
      game = mapDbGame(saved);
    } else {
      await prunePostgresGamesForStudent(game.studentId);
    }
  } else {
    const store = readLocalStore();
    const saved = store.games.find((item) => item.id === id);
    if (saved) {
      isNew = false;
      game = saved;
    } else {
      const previous = store.games;
      store.games = pruneNewestPerStudent([game, ...previous], MAX_GAMES_PER_STUDENT);
      try {
        persistLocalStore(true);
      } catch (error) {
        store.games = previous;
        throw error;
      }
    }
  }

  // Automatically convert player's major blunders (>200cp) into personal SRS cards!
  const playerSide = game.playerColor === "white" ? "w" : "b";
  const blunderPlies = game.plies.filter(
    (p) =>
      p.color === playerSide &&
      p.classification === "blunder" &&
      p.cpl >= 200 &&
      p.bestMoveUci &&
      p.bestMoveUci.length >= 4
  );

  // An idempotent replay must not reset the student's SRS progress back to stage 1.
  if (!isNew) return { game, srsCardsCreated: 0 };

  let srsCardsCreated = 0;
  for (const ply of blunderPlies.slice(0, 4)) {
    try {
      await upsertSrsCard({
        studentId: game.studentId,
        sourceType: "game_blunder",
        sourceId: game.id,
        sourceLabel: `Partai vs ${game.opponentName} · Langkah ${ply.moveNumber}`,
        theme: "blunder",
        fen: ply.fenBefore,
        solutionMoves: [ply.bestMoveUci],
        orientation: game.playerColor,
        hint: `Kamu sempat memainkan ${ply.movePlayedSan} (Blunder -${(
          ply.cpl / 100
        ).toFixed(1)} pion). Cari langkah terbaik untuk menyelamatkan atau memenangkan posisi!`,
        explanation: `Langkah terbaik Stockfish adalah ${ply.bestMoveSan} dibandingkan ${ply.movePlayedSan}.`,
        dueImmediately: true,
      });
      srsCardsCreated += 1;
    } catch (error) {
      // The game is already saved; a card that cannot be created must not fail the request.
      logWarn("GAME_SRS_CARD_FAILED", error, { gameId: game.id });
    }
  }

  return { game, srsCardsCreated };
}

function mapDbGame(row: typeof ssciGames.$inferSelect): AnalyzedGameRecord {
  return {
    id: row.id,
    studentId: row.studentId,
    source: row.source as AnalyzedGameRecord["source"],
    opponentName: row.opponentName,
    botLevel: row.botLevel ?? undefined,
    playerColor: row.playerColor as "white" | "black",
    result: row.result as "win" | "loss" | "draw",
    pgn: row.pgn,
    accuracyWhite: row.accuracyWhite,
    accuracyBlack: row.accuracyBlack,
    playerAccuracy: row.playerAccuracy,
    blunderCount: row.blunderCount,
    mistakeCount: row.mistakeCount,
    inaccuracyCount: row.inaccuracyCount,
    brilliantCount: row.brilliantCount,
    bestCount: row.bestCount,
    plies: row.pliesJson,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function listGames(studentId?: string): Promise<AnalyzedGameRecord[]> {
  if (await shouldUsePostgres()) {
    const db = getDb()!;
    const rows = studentId
      ? await db
          .select()
          .from(ssciGames)
          .where(eq(ssciGames.studentId, studentId))
          .orderBy(desc(ssciGames.createdAt))
          .limit(50)
      : await db.select().from(ssciGames).orderBy(desc(ssciGames.createdAt)).limit(100);
    return rows.map(mapDbGame);
  }
  const all = readLocalStore().games;
  return studentId ? all.filter((g) => g.studentId === studentId) : all;
}

export async function listGamesForStudents(
  studentIds: readonly string[],
  perStudentLimit = 50
): Promise<AnalyzedGameRecord[]> {
  if (studentIds.length === 0) return [];
  if (await shouldUsePostgres()) {
    const db = getDb()!;
    const rows = await db
      .select()
      .from(ssciGames)
      .where(inArray(ssciGames.studentId, [...studentIds]))
      .orderBy(desc(ssciGames.createdAt));
    const counts = new Map<string, number>();
    const kept: typeof rows = [];
    for (const row of rows) {
      const used = counts.get(row.studentId) ?? 0;
      if (used >= perStudentLimit) continue;
      counts.set(row.studentId, used + 1);
      kept.push(row);
    }
    return kept.map(mapDbGame);
  }
  const wanted = new Set(studentIds);
  const counts = new Map<string, number>();
  const kept: AnalyzedGameRecord[] = [];
  for (const game of readLocalStore().games) {
    if (!wanted.has(game.studentId)) continue;
    const used = counts.get(game.studentId) ?? 0;
    if (used >= perStudentLimit) continue;
    counts.set(game.studentId, used + 1);
    kept.push(game);
  }
  return kept;
}

export async function listGameSummaries(studentId?: string): Promise<AnalyzedGameSummary[]> {
  if (await shouldUsePostgres()) {
    const db = getDb()!;
    const rows = studentId
      ? await db
          .select({
            id: ssciGames.id,
            studentId: ssciGames.studentId,
            source: ssciGames.source,
            opponentName: ssciGames.opponentName,
            botLevel: ssciGames.botLevel,
            playerColor: ssciGames.playerColor,
            result: ssciGames.result,
            pgn: ssciGames.pgn,
            accuracyWhite: ssciGames.accuracyWhite,
            accuracyBlack: ssciGames.accuracyBlack,
            playerAccuracy: ssciGames.playerAccuracy,
            blunderCount: ssciGames.blunderCount,
            mistakeCount: ssciGames.mistakeCount,
            inaccuracyCount: ssciGames.inaccuracyCount,
            brilliantCount: ssciGames.brilliantCount,
            bestCount: ssciGames.bestCount,
            pliesJson: ssciGames.pliesJson,
            createdAt: ssciGames.createdAt,
          })
          .from(ssciGames)
          .where(eq(ssciGames.studentId, studentId))
          .orderBy(desc(ssciGames.createdAt))
          .limit(50)
      : await db
          .select({
            id: ssciGames.id,
            studentId: ssciGames.studentId,
            source: ssciGames.source,
            opponentName: ssciGames.opponentName,
            botLevel: ssciGames.botLevel,
            playerColor: ssciGames.playerColor,
            result: ssciGames.result,
            pgn: ssciGames.pgn,
            accuracyWhite: ssciGames.accuracyWhite,
            accuracyBlack: ssciGames.accuracyBlack,
            playerAccuracy: ssciGames.playerAccuracy,
            blunderCount: ssciGames.blunderCount,
            mistakeCount: ssciGames.mistakeCount,
            inaccuracyCount: ssciGames.inaccuracyCount,
            brilliantCount: ssciGames.brilliantCount,
            bestCount: ssciGames.bestCount,
            pliesJson: ssciGames.pliesJson,
            createdAt: ssciGames.createdAt,
          })
          .from(ssciGames)
          .orderBy(desc(ssciGames.createdAt))
          .limit(100);
    return rows.map((row) => summarizeGame(mapDbGame(row)));
  }
  return (await listGames(studentId)).map(summarizeGame);
}

export async function getGame(
  gameId: string,
  studentId: string
): Promise<AnalyzedGameRecord | null> {
  if (await shouldUsePostgres()) {
    const db = getDb()!;
    const rows = await db
      .select()
      .from(ssciGames)
      .where(and(eq(ssciGames.id, gameId), eq(ssciGames.studentId, studentId)))
      .limit(1);
    return rows[0] ? mapDbGame(rows[0]) : null;
  }
  return (
    readLocalStore().games.find((game) => game.id === gameId && game.studentId === studentId) ??
    null
  );
}

export async function markGameRetrySolved(
  gameId: string,
  studentId: string,
  plyNumber: number
): Promise<AnalyzedGameRecord | null> {
  if (await shouldUsePostgres()) {
    const db = getDb()!;
    const rows = await db
      .select()
      .from(ssciGames)
      .where(and(eq(ssciGames.id, gameId), eq(ssciGames.studentId, studentId)))
      .limit(1);
    if (!rows[0]) return null;
    // Compare-and-swap on the previous plies: two concurrent retries on different plies of the
    // same game must both survive instead of the last write erasing the other.
    for (let attempt = 0; attempt < 2; attempt++) {
      const current =
        attempt === 0
          ? rows[0]
          : (
              await db
                .select()
                .from(ssciGames)
                .where(and(eq(ssciGames.id, gameId), eq(ssciGames.studentId, studentId)))
                .limit(1)
            )[0];
      if (!current) return null;
      const plies: GameReviewPly[] = current.pliesJson.map((p) =>
        p.ply === plyNumber ? { ...p, retrySolved: true } : p
      );
      const updated = await db
        .update(ssciGames)
        .set({ pliesJson: plies })
        .where(and(eq(ssciGames.id, gameId), eq(ssciGames.pliesJson, current.pliesJson)))
        .returning();
      if (updated[0]) return mapDbGame(updated[0]);
    }
    return null;
  }

  const store = readLocalStore();
  const idx = store.games.findIndex(
    (g) => g.id === gameId && g.studentId === studentId
  );
  if (idx < 0) return null;
  store.games[idx] = {
    ...store.games[idx],
    plies: store.games[idx].plies.map((p) =>
      p.ply === plyNumber ? { ...p, retrySolved: true } : p
    ),
  };
  persistLocalStore();
  return store.games[idx];
}

// ================= BOARD VISION SESSIONS =================
export async function saveVisionSession(
  input: Omit<VisionSessionRecord, "id" | "createdAt">
): Promise<VisionSessionRecord> {
  const id = `vis-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const now = new Date();
  const rec: VisionSessionRecord = {
    ...input,
    id,
    createdAt: now.toISOString(),
  };

  if (await shouldUsePostgres()) {
    const db = getDb()!;
    await db.insert(ssciVisionSessions).values({
      id,
      studentId: rec.studentId,
      mode: rec.mode,
      durationSec: rec.durationSec,
      orientation: rec.orientation,
      hideLabels: rec.hideLabels,
      score: rec.score,
      attempts: rec.attempts,
      accuracyPct: rec.accuracyPct,
      createdAt: now,
    });
    await prunePostgresVisionForStudent(rec.studentId);
    return rec;
  }

  const store = readLocalStore();
  store.visionSessions.unshift(rec);
  store.visionSessions = pruneNewestPerStudent(
    store.visionSessions,
    MAX_VISION_SESSIONS_PER_STUDENT
  );
  persistLocalStore();
  return rec;
}

async function prunePostgresGamesForStudent(studentId: string): Promise<void> {
  const db = getDb()!;
  const keep = await db
    .select({ id: ssciGames.id })
    .from(ssciGames)
    .where(eq(ssciGames.studentId, studentId))
    .orderBy(desc(ssciGames.createdAt))
    .limit(MAX_GAMES_PER_STUDENT);
  const keepIds = keep.map((row) => row.id);
  if (keepIds.length < MAX_GAMES_PER_STUDENT) return;
  const extras = await db
    .select({ id: ssciGames.id })
    .from(ssciGames)
    .where(eq(ssciGames.studentId, studentId))
    .orderBy(desc(ssciGames.createdAt));
  const drop = extras.slice(MAX_GAMES_PER_STUDENT).map((row) => row.id);
  if (drop.length > 0) {
    await db.delete(ssciGames).where(inArray(ssciGames.id, drop));
  }
}

async function prunePostgresVisionForStudent(studentId: string): Promise<void> {
  const db = getDb()!;
  const extras = await db
    .select({ id: ssciVisionSessions.id })
    .from(ssciVisionSessions)
    .where(eq(ssciVisionSessions.studentId, studentId))
    .orderBy(desc(ssciVisionSessions.createdAt));
  const drop = extras.slice(MAX_VISION_SESSIONS_PER_STUDENT).map((row) => row.id);
  if (drop.length > 0) {
    await db.delete(ssciVisionSessions).where(inArray(ssciVisionSessions.id, drop));
  }
}

export async function countStudentGamesOnWibDate(
  studentId: string,
  dateWib: string = todayWibIso()
): Promise<number> {
  const games = await listGames(studentId);
  return games.filter((game) => todayWibIso(new Date(game.createdAt)) === dateWib).length;
}

function mapVisionRow(r: {
  id: string;
  studentId: string;
  mode: string;
  durationSec: number;
  orientation: string;
  hideLabels: boolean;
  score: number;
  attempts: number;
  accuracyPct: number;
  createdAt: Date;
}): VisionSessionRecord {
  return {
    id: r.id,
    studentId: r.studentId,
    mode: r.mode as VisionMode,
    durationSec: r.durationSec,
    orientation: r.orientation as VisionSessionRecord["orientation"],
    hideLabels: r.hideLabels,
    score: r.score,
    attempts: r.attempts,
    accuracyPct: r.accuracyPct,
    createdAt: r.createdAt.toISOString(),
  };
}

export async function listVisionSessions(
  studentId?: string,
  mode?: VisionMode
): Promise<VisionSessionRecord[]> {
  if (await shouldUsePostgres()) {
    const db = getDb()!;
    const conds = [];
    if (studentId) conds.push(eq(ssciVisionSessions.studentId, studentId));
    if (mode) conds.push(eq(ssciVisionSessions.mode, mode));
    const rows =
      conds.length > 0
        ? await db
            .select()
            .from(ssciVisionSessions)
            .where(and(...conds))
            .orderBy(desc(ssciVisionSessions.createdAt))
            .limit(studentId ? 100 : 200)
        : await db
            .select()
            .from(ssciVisionSessions)
            .orderBy(desc(ssciVisionSessions.createdAt))
            .limit(200);
    return rows.map(mapVisionRow);
  }

  return readLocalStore().visionSessions.filter((s) => {
    if (studentId && s.studentId !== studentId) return false;
    if (mode && s.mode !== mode) return false;
    return true;
  });
}

export async function listVisionSessionsForStudents(
  studentIds: readonly string[],
  mode?: VisionMode,
  limit = 200
): Promise<VisionSessionRecord[]> {
  if (studentIds.length === 0) return [];
  if (await shouldUsePostgres()) {
    const db = getDb()!;
    const conds = [inArray(ssciVisionSessions.studentId, [...studentIds])];
    if (mode) conds.push(eq(ssciVisionSessions.mode, mode));
    const rows = await db
      .select()
      .from(ssciVisionSessions)
      .where(and(...conds))
      .orderBy(desc(ssciVisionSessions.createdAt))
      .limit(limit);
    return rows.map(mapVisionRow);
  }
  const allowed = new Set(studentIds);
  return readLocalStore()
    .visionSessions.filter((session) => {
      if (!allowed.has(session.studentId)) return false;
      if (mode && session.mode !== mode) return false;
      return true;
    })
    .slice(0, limit);
}

export async function listSrsCardsForStudents(
  studentIds: readonly string[]
): Promise<SrsCard[]> {
  if (studentIds.length === 0) return [];
  if (await shouldUsePostgres()) {
    const db = getDb()!;
    const rows = await db
      .select()
      .from(ssciSrsCards)
      .where(inArray(ssciSrsCards.studentId, [...studentIds]))
      .orderBy(desc(ssciSrsCards.createdAt));
    return rows.map(mapDbSrsCard);
  }
  const allowed = new Set(studentIds);
  return readLocalStore().srsCards.filter((card) => allowed.has(card.studentId));
}

// ================= COACH WEAKNESS RADAR =================
export async function buildCoachRadar(
  students: StudentRecord[],
  classId?: string
): Promise<CoachRadarStudentSummary[]> {
  const nowMs = Date.now();
  const targetStudents = classId
    ? students.filter((s) => s.classId === classId)
    : students;
  const targetIds = targetStudents.map((s) => s.id);
  const [allGames, allSrs, allVision] = await Promise.all([
    listGamesForStudents(targetIds),
    listSrsCardsForStudents(targetIds),
    listVisionSessionsForStudents(targetIds),
  ]);

  return targetStudents.map((stu) => {
    const games = allGames.filter((g) => g.studentId === stu.id);
    const srs = allSrs.filter((c) => c.studentId === stu.id);
    const vision = allVision.filter((v) => v.studentId === stu.id);

    const avgGameAccuracy =
      games.length > 0
        ? Math.round(
            games.reduce((acc, g) => acc + g.playerAccuracy, 0) / games.length
          )
        : null;
    const totalBlunders = games.reduce((acc, g) => acc + g.blunderCount, 0);
    const retriesSolved = games.reduce(
      (acc, g) => acc + g.plies.filter((p) => p.retrySolved).length,
      0
    );

    const srsDueCount = srs.filter(
      (c) => c.status === "learning" && new Date(c.nextReviewAt).getTime() <= nowMs
    ).length;
    const srsMasteredCount = srs.filter((c) => c.status === "mastered").length;

    const coordSessions = vision.filter((v) => v.mode === "coord_sprint");
    const sanSessions = vision.filter((v) => v.mode === "fide_san");
    const pieceSessions = vision.filter((v) => v.mode === "piece_vision");

    const visionCoordBest =
      coordSessions.length > 0
        ? Math.max(...coordSessions.map((v) => v.score))
        : 0;
    const visionSanAccuracy =
      sanSessions.length > 0
        ? Math.round(
            sanSessions.reduce((acc, v) => acc + v.accuracyPct, 0) /
              sanSessions.length
          )
        : null;
    const visionPieceBest =
      pieceSessions.length > 0
        ? Math.max(...pieceSessions.map((v) => v.score))
        : 0;

    let weakestTheme: { theme: PuzzleTheme; acc: number } | null = null;
    for (const [theme, stat] of Object.entries(stu.themeStats) as [
      PuzzleTheme,
      { attempts: number; solved: number }
    ][]) {
      if (stat.attempts === 0) continue;
      const acc = Math.round((stat.solved / stat.attempts) * 100);
      if (!weakestTheme || acc < weakestTheme.acc) {
        weakestTheme = { theme, acc };
      }
    }

    return {
      studentId: stu.id,
      name: stu.name,
      classId: stu.classId,
      avgGameAccuracy,
      gamesAnalyzed: games.length,
      totalBlunders,
      retriesSolved,
      srsDueCount,
      srsMasteredCount,
      srsTotalCount: srs.length,
      visionCoordBest,
      visionSanAccuracy,
      visionPieceBest,
      weakestTheme,
      recentGames: games.slice(0, 5).map((g) => ({
        id: g.id,
        opponentName: g.opponentName,
        playerColor: g.playerColor,
        result: g.result,
        playerAccuracy: g.playerAccuracy,
        blunderCount: g.blunderCount,
        createdAt: g.createdAt,
      })),
    };
  });
}

// ================= AI RESPONSE CACHE (SHA-256) =================
export function makeAiCacheKey(
  fen: string,
  moveUci: string,
  contextType: string
): string {
  const normalized = `${normalizeFenKey(fen)}|${moveUci.trim().toLowerCase()}|${contextType.trim().toLowerCase()}`;
  return crypto.createHash("sha256").update(normalized).digest("hex");
}

function cacheExpiry(from: Date): Date {
  return new Date(from.getTime() + AI_CACHE_TTL_MS);
}

async function sweepAiCache(): Promise<void> {
  const now = new Date();
  if (await shouldUsePostgres()) {
    const db = getDb()!;
    await db.delete(ssciAiCache).where(lt(ssciAiCache.expiresAt, now));
    const [{ value: total }] = await db
      .select({ value: sql<number>`count(*)` })
      .from(ssciAiCache);
    const extra = Number(total) - AI_CACHE_MAX_ROWS;
    if (extra > 0) {
      const oldest = await db
        .select({ cacheKey: ssciAiCache.cacheKey })
        .from(ssciAiCache)
        .orderBy(ssciAiCache.lastUsedAt)
        .limit(extra);
      if (oldest.length > 0) {
        await db.delete(ssciAiCache).where(
          inArray(
            ssciAiCache.cacheKey,
            oldest.map((row) => row.cacheKey)
          )
        );
      }
    }
    return;
  }

  const store = readLocalStore();
  for (const [key, entry] of Object.entries(store.aiCache)) {
    if (!entry.expiresAt || Date.parse(entry.expiresAt) <= now.getTime()) {
      delete store.aiCache[key];
    }
  }
  const keys = Object.values(store.aiCache).sort((a, b) =>
    a.lastUsedAt.localeCompare(b.lastUsedAt)
  );
  while (keys.length > AI_CACHE_MAX_ROWS) {
    const oldest = keys.shift();
    if (!oldest) break;
    delete store.aiCache[oldest.cacheKey];
  }
}

export async function getAiCache(
  cacheKey: string
): Promise<CachedAiResponse | null> {
  if (await shouldUsePostgres()) {
    const db = getDb()!;
    const rows = await db
      .select()
      .from(ssciAiCache)
      .where(eq(ssciAiCache.cacheKey, cacheKey))
      .limit(1);
    if (!rows[0]) return null;
    if (rows[0].expiresAt.getTime() <= Date.now()) {
      await db.delete(ssciAiCache).where(eq(ssciAiCache.cacheKey, cacheKey));
      return null;
    }
    await db
      .update(ssciAiCache)
      .set({
        hitCount: sql`${ssciAiCache.hitCount} + 1`,
        lastUsedAt: new Date(),
      })
      .where(eq(ssciAiCache.cacheKey, cacheKey));
    return rows[0].responseJson as CachedAiResponse;
  }

  const store = readLocalStore();
  const entry = store.aiCache[cacheKey];
  if (!entry) return null;
  if (!entry.expiresAt || Date.parse(entry.expiresAt) <= Date.now()) {
    delete store.aiCache[cacheKey];
    persistLocalStore();
    return null;
  }
  entry.hitCount += 1;
  entry.lastUsedAt = new Date().toISOString();
  persistLocalStore();
  return entry.response;
}

export async function setAiCache(
  cacheKey: string,
  contextType: string,
  fen: string,
  moveUci: string,
  response: CachedAiResponse
): Promise<void> {
  const now = new Date();
  if (await shouldUsePostgres()) {
    const db = getDb()!;
    await db
      .insert(ssciAiCache)
      .values({
        cacheKey,
        contextType,
        fen,
        moveUci,
        responseJson: response,
        hitCount: 0,
        createdAt: now,
        lastUsedAt: now,
        expiresAt: cacheExpiry(now),
      })
      .onConflictDoUpdate({
        target: ssciAiCache.cacheKey,
        set: {
          responseJson: response,
          lastUsedAt: now,
          expiresAt: cacheExpiry(now),
        },
      });
    await sweepAiCache();
    return;
  }

  const store = readLocalStore();
  store.aiCache[cacheKey] = {
    cacheKey,
    contextType,
    fen,
    moveUci,
    response,
    hitCount: store.aiCache[cacheKey]?.hitCount ?? 0,
    createdAt: store.aiCache[cacheKey]?.createdAt ?? now.toISOString(),
    lastUsedAt: now.toISOString(),
    expiresAt: cacheExpiry(now).toISOString(),
  };
  await sweepAiCache();
  persistLocalStore();
}

export async function getAiCacheStats(): Promise<AiCacheStats> {
  const storageMode = getStorageMode();
  if (await shouldUsePostgres()) {
    const db = getDb()!;
    const [agg] = await db
      .select({
        totalEntries: sql<number>`count(*)`,
        totalHits: sql<number>`coalesce(sum(${ssciAiCache.hitCount}), 0)`,
      })
      .from(ssciAiCache);
    const rows = await db
      .select()
      .from(ssciAiCache)
      .orderBy(desc(ssciAiCache.lastUsedAt))
      .limit(12);
    const totalHits = Number(agg?.totalHits ?? 0);
    return {
      storageMode,
      totalEntries: Number(agg?.totalEntries ?? 0),
      totalHits,
      estimatedSavedCalls: totalHits,
      recentEntries: rows.slice(0, 12).map((r) => ({
        cacheKey: r.cacheKey.slice(0, 12),
        contextType: r.contextType,
        fen: r.fen,
        moveUci: r.moveUci,
        hitCount: r.hitCount,
        lastUsedAt: r.lastUsedAt.toISOString(),
      })),
    };
  }

  const entries = Object.values(readLocalStore().aiCache).sort((a, b) =>
    b.lastUsedAt.localeCompare(a.lastUsedAt)
  );
  const totalHits = entries.reduce((acc, e) => acc + e.hitCount, 0);
  return {
    storageMode,
    totalEntries: entries.length,
    totalHits,
    estimatedSavedCalls: totalHits,
    recentEntries: entries.slice(0, 12).map((e) => ({
      cacheKey: e.cacheKey.slice(0, 12),
      contextType: e.contextType,
      fen: e.fen,
      moveUci: e.moveUci,
      hitCount: e.hitCount,
      lastUsedAt: e.lastUsedAt,
    })),
  };
}

export async function clearAiCache(): Promise<number> {
  if (await shouldUsePostgres()) {
    const db = getDb()!;
    const deleted = await db.delete(ssciAiCache).returning();
    return deleted.length;
  }
  const store = readLocalStore();
  const count = Object.keys(store.aiCache).length;
  store.aiCache = {};
  persistLocalStore();
  return count;
}

// ================= ATTENDANCE & SPP LEDGER (ADMIN + OWNER + PRIVAT ORANG TUA) =================

/** Strip internal-only fields (instructorName, recordedBy) before exposing attendance to students/parents */
export function toPublicAttendanceRecord(
  rec: AttendanceRecord
): PublicAttendanceRecord {
  return {
    id: rec.id,
    classId: rec.classId,
    studentId: rec.studentId,
    sessionDate: rec.sessionDate,
    status: rec.status,
    sppDeducted: rec.sppDeducted,
    note: rec.note,
    updatedAt: rec.updatedAt,
  };
}

function mapAttendanceRow(r: {
  id: string;
  classId: string;
  studentId: string;
  sessionDate: string;
  status: string;
  sppDeducted: number;
  instructorName: string | null;
  note: string | null;
  recordedBy: string | null;
  updatedAt: Date;
  voidedAt: Date | null;
  voidedBy: string | null;
}): AttendanceRecord {
  return {
    id: r.id,
    classId: r.classId,
    studentId: r.studentId,
    sessionDate: r.sessionDate,
    status: r.status as AttendanceStatus,
    sppDeducted: r.sppDeducted === 1 ? 1 : 0,
    instructorName: r.instructorName ?? "",
    note: r.note ?? "",
    recordedBy: r.recordedBy ?? "Admin SSCI",
    updatedAt: r.updatedAt.toISOString(),
    voidedAt: r.voidedAt ? r.voidedAt.toISOString() : null,
    voidedBy: r.voidedBy ?? null,
  };
}

/** Strip internal recordedBy before exposing ledger entries to students/parents */
export function toPublicSppEntry(
  entry: SppLedgerEntry
): Omit<SppLedgerEntry, "recordedBy"> {
  return {
    id: entry.id,
    studentId: entry.studentId,
    deltaSessions: entry.deltaSessions,
    amountIdr: entry.amountIdr ?? null,
    paymentDate: entry.paymentDate,
    note: entry.note,
    createdAt: entry.createdAt,
  };
}

export function computeSppSummaryFromData(
  studentId: string,
  attendanceRows: PublicAttendanceRecord[],
  ledgerRows: SppLedgerEntry[]
): StudentSppSummary {
  const stuAtt = attendanceRows
    .filter((r) => r.studentId === studentId && !isVoided(r))
    .sort((a, b) => b.sessionDate.localeCompare(a.sessionDate));
  const stuLed = ledgerRows
    .filter((l) => l.studentId === studentId && !isVoided(l))
    .sort((a, b) => b.paymentDate.localeCompare(a.paymentDate));

  let totalPurchasedSessions = 0;
  for (const l of stuLed) {
    totalPurchasedSessions += Number(l.deltaSessions) || 0;
  }

  let usedPresentSessions = 0;
  let usedAbsentSessions = 0;
  let excusedSessions = 0;
  let holidaySessions = 0;

  for (const r of stuAtt) {
    if (r.status === "present") usedPresentSessions += 1;
    else if (r.status === "absent") usedAbsentSessions += 1;
    else if (r.status === "excused") excusedSessions += 1;
    else if (r.status === "holiday") holidaySessions += 1;
  }

  const totalDeductedSessions = usedPresentSessions + usedAbsentSessions;
  const remainingSessions = totalPurchasedSessions - totalDeductedSessions;
  const quotaState: StudentSppSummary["quotaState"] =
    remainingSessions < 0
      ? "arrears"
      : remainingSessions === 0
      ? "empty"
      : remainingSessions === 1
      ? "low"
      : "ok";

  return {
    studentId,
    totalPurchasedSessions,
    usedPresentSessions,
    usedAbsentSessions,
    excusedSessions,
    holidaySessions,
    totalDeductedSessions,
    remainingSessions,
    quotaState,
    lastAttendanceDate: stuAtt[0]?.sessionDate ?? null,
    lastAttendanceStatus: stuAtt[0]?.status ?? null,
    lastTopUpDate: stuLed[0]?.paymentDate ?? null,
  };
}

export function computeInstructorSummaries(
  attendanceRows: AttendanceRecord[]
): InstructorSessionSummary[] {
  // Deduplicate by (classId, sessionDate, instructorName) so 1 class of N students counts as 1 session
  const sessionMap = new Map<
    string,
    {
      instructorName: string;
      classId: string;
      sessionDate: string;
      isHolidayOnly: boolean;
    }
  >();

  for (const row of attendanceRows) {
    if (isVoided(row)) continue;
    const instructor = row.instructorName?.trim();
    if (!instructor) continue;
    const key = `${row.classId}::${row.sessionDate}::${instructor.toLowerCase()}`;
    const existing = sessionMap.get(key);
    const isHoliday = row.status === "holiday";
    if (!existing) {
      sessionMap.set(key, {
        instructorName: instructor,
        classId: row.classId,
        sessionDate: row.sessionDate,
        isHolidayOnly: isHoliday,
      });
    } else if (!isHoliday) {
      existing.isHolidayOnly = false;
    }
  }

  const byInstructor = new Map<
    string,
    {
      instructorName: string;
      totalSessions: number;
      holidaySessions: number;
      activeSessions: number;
      dates: Set<string>;
      classIds: Set<string>;
    }
  >();

  for (const sess of sessionMap.values()) {
    const key = sess.instructorName.toLowerCase();
    let agg = byInstructor.get(key);
    if (!agg) {
      agg = {
        instructorName: sess.instructorName,
        totalSessions: 0,
        holidaySessions: 0,
        activeSessions: 0,
        dates: new Set<string>(),
        classIds: new Set<string>(),
      };
      byInstructor.set(key, agg);
    }
    agg.totalSessions += 1;
    if (sess.isHolidayOnly) agg.holidaySessions += 1;
    else agg.activeSessions += 1;
    agg.dates.add(sess.sessionDate);
    agg.classIds.add(sess.classId);
  }

  return Array.from(byInstructor.values())
    .map((item) => ({
      instructorName: item.instructorName,
      totalSessions: item.totalSessions,
      holidaySessions: item.holidaySessions,
      activeSessions: item.activeSessions,
      dates: Array.from(item.dates).sort((a, b) => b.localeCompare(a)),
      classIds: Array.from(item.classIds),
    }))
    .sort((a, b) => b.activeSessions - a.activeSessions || b.totalSessions - a.totalSessions);
}

export async function upsertClassAttendanceBatch(input: {
  classId: string;
  sessionDate: string;
  instructorName: string;
  recordedBy: string;
  entries: Array<{ studentId: string; status: AttendanceStatus; note?: string }>;
}): Promise<AttendanceRecord[]> {
  const now = new Date();
  const nowIso = now.toISOString();
  const instructor = input.instructorName.trim();
  const upserted: AttendanceRecord[] = input.entries.map((entry) => {
    const sppDeducted: 0 | 1 =
      entry.status === "present" || entry.status === "absent" ? 1 : 0;
    return {
      id: `att:${input.classId}:${input.sessionDate}:${entry.studentId}`,
      classId: input.classId,
      studentId: entry.studentId,
      sessionDate: input.sessionDate,
      status: entry.status,
      sppDeducted,
      instructorName: instructor,
      note: (entry.note ?? "").trim().slice(0, 160),
      recordedBy: input.recordedBy,
      updatedAt: nowIso,
      voidedAt: null,
      voidedBy: null,
    };
  });
  const keptIds = new Set(upserted.map((rec) => rec.studentId));

  if (await shouldUsePostgres()) {
    const db = getDb()!;
    await db.transaction(async (tx) => {
      await tx
        .insert(ssciAttendance)
        .values(
          upserted.map((rec) => ({
            id: rec.id,
            classId: rec.classId,
            studentId: rec.studentId,
            sessionDate: rec.sessionDate,
            status: rec.status,
            sppDeducted: rec.sppDeducted,
            instructorName: rec.instructorName,
            note: rec.note,
            recordedBy: rec.recordedBy,
            updatedAt: now,
            voidedAt: null,
            voidedBy: null,
          }))
        )
        .onConflictDoUpdate({
          target: [
            ssciAttendance.classId,
            ssciAttendance.sessionDate,
            ssciAttendance.studentId,
          ],
          set: {
            status: sql`excluded.status`,
            sppDeducted: sql`excluded.spp_deducted`,
            instructorName: sql`excluded.instructor_name`,
            note: sql`excluded.note`,
            recordedBy: sql`excluded.recorded_by`,
            updatedAt: sql`excluded.updated_at`,
            voidedAt: null,
            voidedBy: null,
          },
        });
      const existing = await tx
        .select({ studentId: ssciAttendance.studentId })
        .from(ssciAttendance)
        .where(
          and(
            eq(ssciAttendance.classId, input.classId),
            eq(ssciAttendance.sessionDate, input.sessionDate),
            isNull(ssciAttendance.voidedAt)
          )
        );
      const missing = existing
        .map((row) => row.studentId)
        .filter((studentId) => !keptIds.has(studentId));
      if (missing.length > 0) {
        await tx
          .update(ssciAttendance)
          .set({ voidedAt: now, voidedBy: input.recordedBy, updatedAt: now })
          .where(
            and(
              eq(ssciAttendance.classId, input.classId),
              eq(ssciAttendance.sessionDate, input.sessionDate),
              inArray(ssciAttendance.studentId, missing)
            )
          );
      }
    });
    return upserted;
  }

  mutateLocalStore((store) => {
    const byId = new Map(store.attendanceRecords.map((r) => [r.id, r]));
    for (const rec of upserted) {
      byId.set(rec.id, rec);
    }
    for (const rec of byId.values()) {
      if (
        rec.classId === input.classId &&
        rec.sessionDate === input.sessionDate &&
        !keptIds.has(rec.studentId) &&
        !isVoided(rec)
      ) {
        byId.set(rec.id, {
          ...rec,
          voidedAt: nowIso,
          voidedBy: input.recordedBy,
          updatedAt: nowIso,
        });
      }
    }
    store.attendanceRecords = Array.from(byId.values()).sort(
      (a, b) =>
        b.sessionDate.localeCompare(a.sessionDate) ||
        a.classId.localeCompare(b.classId) ||
        a.studentId.localeCompare(b.studentId)
    );
  });
  return upserted;
}

export async function deleteClassSessionAttendance(
  classId: string,
  sessionDate: string,
  voidedBy = "Admin SSCI"
): Promise<number> {
  const now = new Date();
  if (await shouldUsePostgres()) {
    const db = getDb()!;
    const updated = await db
      .update(ssciAttendance)
      .set({ voidedAt: now, voidedBy, updatedAt: now })
      .where(
        and(
          eq(ssciAttendance.classId, classId),
          eq(ssciAttendance.sessionDate, sessionDate),
          isNull(ssciAttendance.voidedAt)
        )
      )
      .returning();
    return updated.length;
  }

  return mutateLocalStore((store) => {
    let count = 0;
    const voidedAt = now.toISOString();
    store.attendanceRecords = store.attendanceRecords.map((row) => {
      if (row.classId !== classId || row.sessionDate !== sessionDate || isVoided(row)) {
        return row;
      }
      count += 1;
      return { ...row, voidedAt, voidedBy, updatedAt: voidedAt };
    });
    return count;
  });
}

export async function restoreClassSessionAttendance(
  classId: string,
  sessionDate: string
): Promise<number> {
  const now = new Date();
  if (await shouldUsePostgres()) {
    const db = getDb()!;
    const updated = await db
      .update(ssciAttendance)
      .set({ voidedAt: null, voidedBy: null, updatedAt: now })
      .where(
        and(
          eq(ssciAttendance.classId, classId),
          eq(ssciAttendance.sessionDate, sessionDate)
        )
      )
      .returning();
    return updated.length;
  }

  return mutateLocalStore((store) => {
    let count = 0;
    store.attendanceRecords = store.attendanceRecords.map((row) => {
      if (row.classId !== classId || row.sessionDate !== sessionDate || !isVoided(row)) {
        return row;
      }
      count += 1;
      return { ...row, voidedAt: null, voidedBy: null, updatedAt: now.toISOString() };
    });
    return count;
  });
}

const ATTENDANCE_ADMIN_LIMIT = 10_000;

function resolveAttendanceRange(filters?: {
  date?: string;
  fromDate?: string;
  toDate?: string;
}): { date?: string; fromDate?: string; toDate?: string } {
  if (filters?.date || filters?.fromDate || filters?.toDate) {
    return {
      date: filters.date,
      fromDate: filters.fromDate,
      toDate: filters.toDate,
    };
  }
  return defaultAttendanceDateRange(todayWibIso());
}

export async function listAttendanceRecords(filters?: {
  classId?: string;
  studentId?: string;
  date?: string;
  fromDate?: string;
  toDate?: string;
  limit?: number | null;
  includeVoided?: boolean;
}): Promise<AttendanceRecord[]> {
  const range = resolveAttendanceRange(filters);
  const limit = filters?.limit === null ? undefined : (filters?.limit ?? ATTENDANCE_ADMIN_LIMIT);
  if (await shouldUsePostgres()) {
    const db = getDb()!;
    const conds = [];
    if (filters?.classId) conds.push(eq(ssciAttendance.classId, filters.classId));
    if (filters?.studentId) conds.push(eq(ssciAttendance.studentId, filters.studentId));
    if (range.date) conds.push(eq(ssciAttendance.sessionDate, range.date));
    if (range.fromDate) conds.push(gte(ssciAttendance.sessionDate, range.fromDate));
    if (range.toDate) conds.push(lte(ssciAttendance.sessionDate, range.toDate));
    if (!filters?.includeVoided) conds.push(isNull(ssciAttendance.voidedAt));

    const query = db
      .select()
      .from(ssciAttendance)
      .where(conds.length > 0 ? and(...conds) : undefined)
      .orderBy(desc(ssciAttendance.sessionDate));
    const rows = limit === undefined ? await query : await query.limit(limit);

    return rows.map(mapAttendanceRow);
  }

  const rows = readLocalStore()
    .attendanceRecords.filter((r) => {
      if (!filters?.includeVoided && isVoided(r)) return false;
      if (filters?.classId && r.classId !== filters.classId) return false;
      if (filters?.studentId && r.studentId !== filters.studentId) return false;
      if (range.date && r.sessionDate !== range.date) return false;
      if (range.fromDate && r.sessionDate < range.fromDate) return false;
      if (range.toDate && r.sessionDate > range.toDate) return false;
      return true;
    })
    .sort((a, b) => b.sessionDate.localeCompare(a.sessionDate));
  return limit === undefined ? rows : rows.slice(0, limit);
}

/** Public-safe attendance query for students & parents: ALWAYS strips instructorName & recordedBy */
export async function listPublicStudentAttendance(
  studentId: string,
  limit = 20
): Promise<PublicAttendanceRecord[]> {
  const rows = await listAttendanceRecords({ studentId, limit, fromDate: "0000-01-01" });
  return rows.map(toPublicAttendanceRecord);
}

export interface SppLedgerInput {
  studentId: string;
  deltaSessions: number;
  amountIdr?: number | null;
  paymentDate?: string;
  note?: string;
  recordedBy: string;
}

/** Deterministic id when an idempotency key is supplied, so a replayed request cannot double-credit. */
function sppEntryId(idempotencyKey: string | undefined, studentId: string): string {
  // 72 random bits: a bulk top-up inserts many rows within the same millisecond.
  if (!idempotencyKey) return `spp-${Date.now()}-${crypto.randomBytes(9).toString("hex")}`;
  return `spp-${crypto
    .createHash("sha256")
    .update(`${idempotencyKey}:${studentId}`)
    .digest("hex")
    .slice(0, 32)}`;
}

function toSppLedgerEntry(input: SppLedgerInput, id: string): SppLedgerEntry {
  return {
    id,
    studentId: input.studentId,
    deltaSessions: Math.trunc(input.deltaSessions),
    amountIdr:
      typeof input.amountIdr === "number" && Number.isFinite(input.amountIdr)
        ? Math.max(0, Math.round(input.amountIdr))
        : null,
    paymentDate: input.paymentDate ?? todayWibIso(),
    note: (input.note ?? "").trim().slice(0, 160),
    recordedBy: input.recordedBy,
    createdAt: new Date().toISOString(),
  };
}

function mapDbSppLedgerEntry(row: typeof ssciSppLedger.$inferSelect): SppLedgerEntry {
  return {
    id: row.id,
    studentId: row.studentId,
    deltaSessions: row.deltaSessions,
    amountIdr: row.amountIdr,
    paymentDate: row.paymentDate,
    note: row.note ?? "",
    recordedBy: row.recordedBy ?? "Admin SSCI",
    createdAt: row.createdAt.toISOString(),
    voidedAt: row.voidedAt ? row.voidedAt.toISOString() : null,
    voidedBy: row.voidedBy ?? null,
  };
}

/**
 * Insert ledger rows as one atomic write. Rows whose id already exists are skipped
 * (idempotent replay); only the rows actually inserted are returned.
 */
async function insertSppLedgerRows(rows: SppLedgerEntry[]): Promise<SppLedgerEntry[]> {
  if (rows.length === 0) return [];
  if (await shouldUsePostgres()) {
    const db = getDb()!;
    const inserted = await db
      .insert(ssciSppLedger)
      .values(
        rows.map((entry) => ({
          id: entry.id,
          studentId: entry.studentId,
          deltaSessions: entry.deltaSessions,
          amountIdr: entry.amountIdr,
          paymentDate: entry.paymentDate,
          note: entry.note,
          recordedBy: entry.recordedBy ?? "Admin SSCI",
          createdAt: new Date(entry.createdAt),
        }))
      )
      .onConflictDoNothing({ target: ssciSppLedger.id })
      .returning({ id: ssciSppLedger.id });
    const insertedIds = new Set(inserted.map((row) => row.id));
    return rows.filter((entry) => insertedIds.has(entry.id));
  }

  let fresh: SppLedgerEntry[] = [];
  mutateLocalStore((store) => {
    const existing = new Set(store.sppLedger.map((e) => e.id));
    fresh = rows.filter((entry) => !existing.has(entry.id));
    store.sppLedger = [...fresh, ...store.sppLedger];
  });
  return fresh;
}

async function findSppLedgerEntry(id: string): Promise<SppLedgerEntry | undefined> {
  if (await shouldUsePostgres()) {
    const db = getDb()!;
    const [row] = await db
      .select()
      .from(ssciSppLedger)
      .where(eq(ssciSppLedger.id, id))
      .limit(1);
    return row ? mapDbSppLedgerEntry(row) : undefined;
  }
  return readLocalStore().sppLedger.find((e) => e.id === id);
}

/** Record one ledger entry. With an idempotency key, a replay returns the original entry unchanged. */
export async function addSppLedgerEntry(
  input: SppLedgerInput,
  idempotencyKey?: string
): Promise<SppLedgerEntry> {
  const entry = toSppLedgerEntry(input, sppEntryId(idempotencyKey, input.studentId));
  const [inserted] = await insertSppLedgerRows([entry]);
  return inserted ?? (await findSppLedgerEntry(entry.id)) ?? entry;
}

/** Record many ledger entries as one atomic write: all-or-nothing in PostgreSQL, one file write locally. */
export async function addSppLedgerEntriesBatch(
  inputs: SppLedgerInput[],
  idempotencyKey?: string
): Promise<SppLedgerEntry[]> {
  return insertSppLedgerRows(
    inputs.map((input) => toSppLedgerEntry(input, sppEntryId(idempotencyKey, input.studentId)))
  );
}

export async function deleteSppLedgerEntry(
  entryId: string,
  voidedBy = "Admin SSCI"
): Promise<boolean> {
  const now = new Date();
  if (await shouldUsePostgres()) {
    const db = getDb()!;
    const updated = await db
      .update(ssciSppLedger)
      .set({ voidedAt: now, voidedBy })
      .where(and(eq(ssciSppLedger.id, entryId), isNull(ssciSppLedger.voidedAt)))
      .returning();
    return updated.length > 0;
  }

  return mutateLocalStore((store) => {
    const idx = store.sppLedger.findIndex((e) => e.id === entryId && !isVoided(e));
    if (idx < 0) return false;
    store.sppLedger[idx] = {
      ...store.sppLedger[idx],
      voidedAt: now.toISOString(),
      voidedBy,
    };
    return true;
  });
}

export async function restoreSppLedgerEntry(entryId: string): Promise<boolean> {
  if (await shouldUsePostgres()) {
    const db = getDb()!;
    const updated = await db
      .update(ssciSppLedger)
      .set({ voidedAt: null, voidedBy: null })
      .where(eq(ssciSppLedger.id, entryId))
      .returning();
    return updated.length > 0;
  }

  return mutateLocalStore((store) => {
    const idx = store.sppLedger.findIndex((e) => e.id === entryId && isVoided(e));
    if (idx < 0) return false;
    store.sppLedger[idx] = {
      ...store.sppLedger[idx],
      voidedAt: null,
      voidedBy: null,
    };
    return true;
  });
}

export async function listSppLedgerEntries(filters?: {
  studentId?: string;
  studentIds?: string[];
  fromDate?: string;
  toDate?: string;
  limit?: number | null;
  offset?: number;
  includeVoided?: boolean;
}): Promise<SppLedgerEntry[]> {
  const limit = filters?.limit === undefined ? 100 : filters.limit;
  const offset = filters?.offset ?? 0;
  if (await shouldUsePostgres()) {
    const db = getDb()!;
    const conds = [];
    if (filters?.studentId) conds.push(eq(ssciSppLedger.studentId, filters.studentId));
    if (filters?.studentIds?.length) {
      conds.push(inArray(ssciSppLedger.studentId, filters.studentIds));
    }
    if (filters?.fromDate) conds.push(gte(ssciSppLedger.paymentDate, filters.fromDate));
    if (filters?.toDate) conds.push(lte(ssciSppLedger.paymentDate, filters.toDate));
    if (!filters?.includeVoided) conds.push(isNull(ssciSppLedger.voidedAt));
    const baseQuery =
      conds.length > 0
        ? db
            .select()
            .from(ssciSppLedger)
            .where(and(...conds))
            .orderBy(desc(ssciSppLedger.paymentDate), desc(ssciSppLedger.createdAt), desc(ssciSppLedger.id))
        : db
            .select()
            .from(ssciSppLedger)
            .orderBy(desc(ssciSppLedger.paymentDate), desc(ssciSppLedger.createdAt), desc(ssciSppLedger.id));

    const rows = limit !== null
      ? await baseQuery.limit(limit).offset(offset)
      : offset > 0 ? await baseQuery.offset(offset) : await baseQuery;

    return rows.map(mapDbSppLedgerEntry);
  }

  const sorted = readLocalStore()
    .sppLedger.filter((e) => {
      if (!filters?.includeVoided && isVoided(e)) return false;
      if (filters?.studentId && e.studentId !== filters.studentId) return false;
      if (filters?.studentIds && !filters.studentIds.includes(e.studentId)) return false;
      if (filters?.fromDate && e.paymentDate < filters.fromDate) return false;
      if (filters?.toDate && e.paymentDate > filters.toDate) return false;
      return true;
    })
    .sort(
      (a, b) =>
        b.paymentDate.localeCompare(a.paymentDate) ||
        b.createdAt.localeCompare(a.createdAt) ||
        b.id.localeCompare(a.id)
    );

  return limit !== null ? sorted.slice(offset, offset + limit) : sorted.slice(offset);
}

export async function getStudentSppSummary(
  studentId: string
): Promise<StudentSppSummary> {
  const [attRows, ledRows] = await Promise.all([
    listAttendanceRecords({ studentId }),
    listSppLedgerEntries({ studentId, limit: null }),
  ]);
  return computeSppSummaryFromData(studentId, attRows, ledRows);
}

export async function getAllStudentsSppSummaries(
  studentIds: string[]
): Promise<Record<string, StudentSppSummary>> {
  let attRows: AttendanceRecord[] = [];
  let ledRows: SppLedgerEntry[] = [];

  if (await shouldUsePostgres()) {
    const db = getDb()!;
    if (studentIds.length > 0) {
      const [aRows, lRows] = await Promise.all([
        db
          .select()
          .from(ssciAttendance)
          .where(
            and(
              inArray(ssciAttendance.studentId, studentIds),
              isNull(ssciAttendance.voidedAt)
            )
          ),
        db
          .select()
          .from(ssciSppLedger)
          .where(
            and(inArray(ssciSppLedger.studentId, studentIds), isNull(ssciSppLedger.voidedAt))
          ),
      ]);
      attRows = aRows.map(mapAttendanceRow);
      ledRows = lRows.map(mapDbSppLedgerEntry);
    }
  } else {
    const store = readLocalStore();
    attRows = store.attendanceRecords;
    ledRows = store.sppLedger;
  }

  const out: Record<string, StudentSppSummary> = {};
  for (const sid of studentIds) {
    out[sid] = computeSppSummaryFromData(sid, attRows, ledRows);
  }
  return out;
}

export async function getReportTokenVersion(studentId: string): Promise<number> {
  if (await shouldUsePostgres()) {
    const db = getDb()!;
    const [row] = await db
      .select({ version: ssciUsers.reportTokenVersion })
      .from(ssciUsers)
      .where(eq(ssciUsers.studentId, studentId))
      .limit(1);
    return row?.version ?? 1;
  }
  return readLocalStore().reportTokenVersions[studentId] ?? 1;
}

export async function bumpReportTokenVersion(studentId: string): Promise<number> {
  if (await shouldUsePostgres()) {
    const db = getDb()!;
    const [row] = await db
      .update(ssciUsers)
      .set({
        reportTokenVersion: sql`${ssciUsers.reportTokenVersion} + 1`,
        updatedAt: new Date(),
      })
      .where(eq(ssciUsers.studentId, studentId))
      .returning({ version: ssciUsers.reportTokenVersion });
    return row?.version ?? 1;
  }
  return mutateLocalStore((store) => {
    const next = (store.reportTokenVersions[studentId] ?? 1) + 1;
    store.reportTokenVersions[studentId] = next;
    return next;
  });
}
