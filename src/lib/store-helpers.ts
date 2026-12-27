import { formatRelativeLastActive } from "@/lib/security";
// Type-only: keeps chess.js and the curriculum out of this module's runtime graph.
import type {
  FideValidationResult,
  TacticalVerificationResult,
} from "@/lib/puzzle-validator";
import type { AuthRole } from "@/lib/auth";
import type {
  Assignment,
  BoardTheme,
  ClassRoom,
  CoachProfile,
  Lesson,
  PracticeDrill,
  StudentRecord,
  TacticalPuzzle,
  UserRole,
} from "@/types/ssci";

// ============================ SHARED TYPES ============================

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actor: string;
  action: string;
  detail: string;
}

export interface PersistedState {
  role: UserRole;
  activeStudentId: string;
  globalAiDailyLimit: number;
  lessons: Lesson[];
  puzzles: TacticalPuzzle[];
  archivedLessonIds: string[];
  archivedPuzzleIds: string[];
  drills: PracticeDrill[];
  classes: ClassRoom[];
  coaches: CoachProfile[];
  assignments: Assignment[];
  students: StudentRecord[];
  auditLogs: AuditLogEntry[];
}

export type SyncStatus = "idle" | "saving" | "saved" | "error";
export type StorageMode = "postgresql" | "local-server-json";

export interface UserLocalPrefs {
  soundMuted: boolean;
  ttsEnabled: boolean;
  boardTheme: BoardTheme;
}

export interface InitialSessionHint {
  id: string;
  role: AuthRole;
  studentId?: string;
}

export interface WorkspaceSyncPayload {
  storageMode?: StorageMode;
  workspace?: Partial<PersistedState> | Record<string, unknown> | null;
  aiQuota?: { used: number; limit: number };
}

// ============================ LOCAL PREFERENCES ============================

export const DEFAULT_PREFS: UserLocalPrefs = {
  soundMuted: false,
  ttsEnabled: true,
  boardTheme: "wood",
};

/** Returns null when nothing usable is stored, so the caller keeps DEFAULT_PREFS. */
export function parseStoredPrefs(raw: string | null | undefined): UserLocalPrefs | null {
  if (!raw) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object") return null;
  const stored = parsed as Partial<UserLocalPrefs>;
  return {
    soundMuted: Boolean(stored.soundMuted),
    ttsEnabled: stored.ttsEnabled !== false,
    boardTheme:
      stored.boardTheme === "green" || stored.boardTheme === "blue"
        ? stored.boardTheme
        : "wood",
  };
}

// ============================ STUDENT DIFF (F2-26) ============================

/** JSON-like equality (keys holding `undefined` count as absent) without serialising records. */
function jsonEquals(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) {
    return false;
  }
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (!jsonEquals(a[i], b[i])) return false;
    }
    return true;
  }
  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  for (const key of Object.keys(left)) {
    if (left[key] !== undefined && !jsonEquals(left[key], right[key])) return false;
  }
  for (const key of Object.keys(right)) {
    if (right[key] !== undefined && left[key] === undefined) return false;
  }
  return true;
}

export interface StudentChanges {
  upserts: Array<Partial<StudentRecord> & { id: string }>;
  deletedIds: string[];
}

function fieldOf(record: object, key: string): unknown {
  return (record as Record<string, unknown>)[key];
}

/**
 * Compares by reference first: state updaters copy only the student they touch, so
 * an unchanged roster costs one identity check per student instead of a full
 * serialisation of every field of every student.
 */
export function diffStudents(
  before: readonly StudentRecord[],
  after: readonly StudentRecord[]
): StudentChanges {
  const previous = new Map(before.map((student) => [student.id, student]));
  const currentIds = new Set(after.map((student) => student.id));
  const upserts: StudentChanges["upserts"] = [];
  for (const student of after) {
    const old = previous.get(student.id);
    if (!old) {
      upserts.push(student);
      continue;
    }
    if (old === student) continue;
    let changed: Record<string, unknown> | null = null;
    for (const [key, value] of Object.entries(student)) {
      const previousValue = fieldOf(old, key);
      if (key === "id" || value === previousValue) continue;
      if (!jsonEquals(value, previousValue)) {
        changed ??= { id: student.id };
        changed[key] = value;
      }
    }
    if (changed) upserts.push(changed as Partial<StudentRecord> & { id: string });
  }
  return {
    upserts,
    deletedIds: before.filter((student) => !currentIds.has(student.id)).map((student) => student.id),
  };
}

// ============================ SAVE SLICE + LOCAL MIRROR (F2-26) ============================

/** Until the curriculum is loaded nothing can be told apart from a seed, so keep it all. */
export function shouldSyncPuzzleToServer(
  puzzle: TacticalPuzzle,
  seedPuzzleIds: ReadonlySet<string> | null
): boolean {
  return !seedPuzzleIds || !seedPuzzleIds.has(puzzle.id) || Boolean(puzzle.editedByAdmin);
}

export interface StaffWorkspaceSlice {
  lessons: Lesson[];
  puzzles: TacticalPuzzle[];
  archivedLessonIds: string[];
  archivedPuzzleIds: string[];
  assignments: Assignment[];
  classes: ClassRoom[];
  coaches: CoachProfile[];
  globalAiDailyLimit: number;
  auditLogs: AuditLogEntry[];
}

export function pickStaffWorkspaceSlice(
  state: PersistedState,
  seedPuzzleIds: ReadonlySet<string> | null
): StaffWorkspaceSlice {
  return {
    lessons: state.lessons.filter((lesson) => lesson.source === "coach_custom"),
    puzzles: state.puzzles.filter((puzzle) => shouldSyncPuzzleToServer(puzzle, seedPuzzleIds)),
    archivedLessonIds: state.archivedLessonIds,
    archivedPuzzleIds: state.archivedPuzzleIds,
    assignments: state.assignments,
    classes: state.classes,
    coaches: state.coaches,
    globalAiDailyLimit: state.globalAiDailyLimit,
    auditLogs: state.auditLogs,
  };
}

/** Kept in localStorage while a save is pending: own record for students, changed slice for staff. */
export interface LocalMirror extends Partial<StaffWorkspaceSlice> {
  sessionOwnerId: string;
  role: UserRole;
  activeStudentId: string;
  students?: StudentRecord[];
  /** Staff mirrors list only changed/added students plus deletions, relative to the server roster. */
  studentDelta?: boolean;
  deletedStudentIds?: string[];
}

export type StoredMirror = Partial<LocalMirror>;

export type SaveRequestBody =
  | { scope: "staff_workspace"; workspace: StaffWorkspaceSlice & { studentChanges: StudentChanges } }
  | { scope: "student_self"; studentSelf: StudentRecord };

export interface PreparedSave {
  body: SaveRequestBody;
  mirror: LocalMirror;
}

export function prepareWorkspaceSave({
  state,
  session,
  seedPuzzleIds,
  lastSavedStudents,
}: {
  state: PersistedState;
  session: InitialSessionHint;
  seedPuzzleIds: ReadonlySet<string> | null;
  lastSavedStudents: readonly StudentRecord[];
}): PreparedSave | null {
  const owner = { sessionOwnerId: session.id, role: session.role, activeStudentId: state.activeStudentId };
  if (session.role === "admin") {
    const slice = pickStaffWorkspaceSlice(state, seedPuzzleIds);
    const studentChanges = diffStudents(lastSavedStudents, state.students);
    const changedIds = new Set(studentChanges.upserts.map((upsert) => upsert.id));
    return {
      body: { scope: "staff_workspace", workspace: { ...slice, studentChanges } },
      mirror: {
        ...owner,
        ...slice,
        studentDelta: true,
        students: state.students.filter((student) => changedIds.has(student.id)),
        deletedStudentIds: studentChanges.deletedIds,
      },
    };
  }
  const selfRecord = state.students.find(
    (student) => student.id === (session.studentId ?? session.id)
  );
  if (!selfRecord) return null;
  return {
    body: { scope: "student_self", studentSelf: selfRecord },
    mirror: { ...owner, students: [selfRecord] },
  };
}

export function applyStudentDelta(
  base: readonly StudentRecord[],
  changed: readonly StudentRecord[],
  deletedIds: readonly string[]
): StudentRecord[] {
  const changedById = new Map(changed.map((student) => [student.id, student]));
  const deleted = new Set(deletedIds);
  const present = new Set<string>();
  const next: StudentRecord[] = [];
  for (const student of base) {
    if (deleted.has(student.id)) continue;
    const merged = changedById.get(student.id) ?? student;
    present.add(merged.id);
    next.push(merged);
  }
  for (const student of changed) {
    if (!present.has(student.id)) next.push(student);
  }
  return next;
}

export function mergeMirrorStudents(
  parsed: StoredMirror,
  prevStudents: readonly StudentRecord[],
  session: InitialSessionHint
): StudentRecord[] {
  const saved = parsed.students ?? [];
  if (session.role !== "admin") {
    const selfId = session.studentId ?? session.id;
    return saved.filter(({ id }) => id === selfId);
  }
  if (parsed.studentDelta) {
    return applyStudentDelta(prevStudents, saved, parsed.deletedStudentIds ?? []);
  }
  return parsed.students ?? [...prevStudents];
}

/** A mirror may only be reused by the account that wrote it, and never to claim a staff role. */
export function isMirrorUsable(
  parsed: { sessionOwnerId?: unknown; role?: unknown } | null | undefined,
  session: InitialSessionHint
): boolean {
  if (!parsed) return false;
  const sameOwner = parsed.sessionOwnerId === session.id;
  const studentRoleSpoof = session.role === "student" && parsed.role !== "student";
  return sameOwner && !studentRoleSpoof;
}

/**
 * Parses the localStorage mirror. Returns null only for content the previous reader
 * also ignored (unparsable JSON or JSON `null`); anything else is returned as-is so the
 * owner check can reject and remove it, exactly as before.
 */
export function readLocalMirror(raw: string | null): StoredMirror | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return parsed === null ? null : (parsed as StoredMirror);
  } catch {
    return null;
  }
}

// ============================ PUZZLE AUDIT (F2-11) ============================

export interface PuzzleAuditProgress {
  done: number;
  total: number;
  passed: number;
  flagged: number;
}

export interface PuzzleAuditSummary {
  total: number;
  passed: number;
  flagged: number;
}

export interface PuzzleVerifier {
  validatePuzzleFide: (fen: string, solutionMoves: string[]) => FideValidationResult;
  verifyPuzzleTacticsSync: (
    fen: string,
    solutionMoves: string[],
    externalEvalWhiteCp?: number | null
  ) => TacticalVerificationResult;
}

/** One puzzle of "Audit Semua Puzzle": FIDE layer first, then the depth-3 tactical check. */
export function auditPuzzle(
  puzzle: TacticalPuzzle,
  verifier: PuzzleVerifier
): { puzzle: TacticalPuzzle; passed: boolean } {
  const fide = verifier.validatePuzzleFide(puzzle.fen, puzzle.moves);
  const tac = fide.valid ? verifier.verifyPuzzleTacticsSync(puzzle.fen, puzzle.moves) : null;
  const ok = fide.valid && tac !== null && tac.status !== "fail";
  if (ok) {
    return {
      passed: true,
      puzzle: {
        ...puzzle,
        status: puzzle.status === "draft" ? "draft" : "published",
        isEngineVerified: true,
        engineEvalCp: tac?.evalAfterCp,
      },
    };
  }
  return {
    passed: false,
    puzzle: { ...puzzle, status: "needs_review", isEngineVerified: false },
  };
}

/** Audited results replace by id, so a puzzle deleted mid-audit is not resurrected. */
export function applyAuditedPuzzles(
  state: PersistedState,
  audited: readonly TacticalPuzzle[]
): PersistedState {
  const byId = new Map(audited.map((puzzle) => [puzzle.id, puzzle]));
  return { ...state, puzzles: state.puzzles.map((puzzle) => byId.get(puzzle.id) ?? puzzle) };
}

/** Macrotask boundary so React can flush a progress render and the browser can paint between slices. */
export function yieldToBrowser(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof MessageChannel === "undefined") {
      setTimeout(resolve, 0);
      return;
    }
    const channel = new MessageChannel();
    channel.port1.onmessage = () => {
      channel.port1.close();
      channel.port2.close();
      resolve();
    };
    channel.port2.postMessage(null);
  });
}

export interface TimeSlicedRunOptions {
  /** Main-thread time per slice before yielding (default 10 ms). */
  budgetMs?: number;
  now?: () => number;
  yieldFn?: () => Promise<void>;
  shouldCancel?: () => boolean;
  /** Called after each slice with the number of items finished so far. */
  onProgress?: (done: number) => void;
}

/**
 * Runs `step` over `items` in time-sliced batches. At least one item is processed
 * per slice so a slow item can never starve progress; the caller yields between slices.
 */
export async function runTimeSliced<T, R>(
  items: readonly T[],
  step: (item: T, index: number) => R,
  options: TimeSlicedRunOptions = {}
): Promise<{ results: R[]; completed: number; cancelled: boolean }> {
  const { budgetMs = 10, now = () => performance.now(), yieldFn = yieldToBrowser, shouldCancel, onProgress } = options;
  const results: R[] = [];
  let index = 0;
  while (index < items.length) {
    const sliceStart = now();
    do {
      results.push(step(items[index], index));
      index++;
    } while (index < items.length && now() - sliceStart < budgetMs);
    onProgress?.(index);
    if (index >= items.length || shouldCancel?.()) break;
    await yieldFn();
  }
  return { results, completed: index, cancelled: Boolean(shouldCancel?.()) };
}

// ============================ CURRICULUM SEEDS (F2-8) ============================

/** Slices whose fallback (seed or previous state) cannot be decided until the curriculum is loaded. */
export type SeedFillKey = "classes" | "coaches" | "assignments";

export const ALL_SEED_FILL_KEYS: readonly SeedFillKey[] = ["classes", "coaches", "assignments"];

export interface CurriculumSeed {
  lessons: Lesson[];
  puzzles: TacticalPuzzle[];
  drills: PracticeDrill[];
  classes: ClassRoom[];
  coaches: CoachProfile[];
  assignments: Assignment[];
  lessonIds: ReadonlySet<string>;
  puzzleIds: ReadonlySet<string>;
  initAuditLog: AuditLogEntry;
}

export const INIT_AUDIT_LOG_ID = "log-init-1";

export function buildInitAuditLog(lessons: number, puzzles: number, drills: number): AuditLogEntry {
  return {
    id: INIT_AUDIT_LOG_ID,
    timestamp: "2026-12-07 09:00",
    actor: "Admin SSCI",
    action: "Inisialisasi Portal",
    detail: `Kurikulum aktif (${lessons} Materi, ${puzzles} Puzzle terverifikasi, ${drills} Drill).`,
  };
}

/** Stands in for the real entry until the curriculum chunk is loaded (views wait for it, so it is never shown). */
export const PENDING_INIT_AUDIT_LOG: AuditLogEntry = {
  ...buildInitAuditLog(0, 0, 0),
  detail: "Kurikulum sedang dimuat.",
};

export function replaceInitAuditLog(
  logs: readonly AuditLogEntry[],
  initLog: AuditLogEntry
): AuditLogEntry[] {
  return logs.map((entry) =>
    entry.id === INIT_AUDIT_LOG_ID && entry.detail === PENDING_INIT_AUDIT_LOG.detail ? initLog : entry
  );
}

export function buildCurriculumSeed(data: {
  SEED_LESSONS: Lesson[];
  SEED_PUZZLES: TacticalPuzzle[];
  SEED_DRILLS: PracticeDrill[];
  INITIAL_CLASSES: ClassRoom[];
  INITIAL_COACHES: CoachProfile[];
  INITIAL_ASSIGNMENTS: Assignment[];
}): CurriculumSeed {
  return {
    lessons: data.SEED_LESSONS,
    puzzles: data.SEED_PUZZLES,
    drills: data.SEED_DRILLS,
    classes: data.INITIAL_CLASSES,
    coaches: data.INITIAL_COACHES,
    assignments: data.INITIAL_ASSIGNMENTS,
    lessonIds: new Set(data.SEED_LESSONS.map((lesson) => lesson.id)),
    puzzleIds: new Set(data.SEED_PUZZLES.map((puzzle) => puzzle.id)),
    initAuditLog: buildInitAuditLog(
      data.SEED_LESSONS.length,
      data.SEED_PUZZLES.length,
      data.SEED_DRILLS.length
    ),
  };
}

/** State before any server data: the seed curriculum when known, empty slices otherwise. */
export function createBaseState(
  seeds: CurriculumSeed | null,
  session: InitialSessionHint | null
): PersistedState {
  return {
    role: session?.role ?? "student",
    activeStudentId: session?.studentId ?? "",
    globalAiDailyLimit: 8,
    lessons: seeds?.lessons ?? [],
    puzzles: seeds?.puzzles ?? [],
    archivedLessonIds: [],
    archivedPuzzleIds: [],
    drills: seeds?.drills ?? [],
    classes: seeds?.classes ?? [],
    coaches: seeds?.coaches ?? [],
    assignments: seeds?.assignments ?? [],
    students: [],
    auditLogs: [seeds?.initAuditLog ?? PENDING_INIT_AUDIT_LOG],
  };
}

function normalizeLegacyLessonTrack(lesson: Lesson): Lesson {
  const rawTrack = lesson.track as string;
  if (rawTrack === "Endgame & Strategi") {
    return { ...lesson, track: "Taktik Dasar" };
  }
  return lesson;
}

export function mergeLessonsWithSeeds(
  savedLessons: Lesson[] | undefined,
  archivedIds: string[],
  seedLessons: readonly Lesson[]
): Lesson[] {
  const archived = new Set(archivedIds);
  const custom = (savedLessons ?? [])
    .filter((l) => l.source === "coach_custom")
    .map(normalizeLegacyLessonTrack);
  const seeds = seedLessons.filter((s) => !archived.has(s.id));
  return [...custom, ...seeds];
}

export function mergePuzzlesWithSeeds(
  savedPuzzles: TacticalPuzzle[] | undefined,
  archivedIds: string[],
  seedPuzzles: readonly TacticalPuzzle[]
): TacticalPuzzle[] {
  const archived = new Set(archivedIds);
  const savedMap = new Map<string, TacticalPuzzle>();
  for (const p of savedPuzzles ?? []) {
    if (p?.id) savedMap.set(p.id, p);
  }
  const seedIds = new Set(seedPuzzles.map((p) => p.id));
  // Preserve ALL non-seed puzzles regardless of source (ssci_custom, lichess_cc0, chesscom)
  const customOrImported = (savedPuzzles ?? []).filter(
    (p) => p?.id && !seedIds.has(p.id) && !archived.has(p.id)
  );
  // Keep seed puzzles fresh from source code unless explicitly edited by Admin
  const seeds = seedPuzzles.filter((s) => !archived.has(s.id)).map((seed) => {
    const saved = savedMap.get(seed.id);
    return saved?.editedByAdmin ? saved : seed;
  });
  return [...customOrImported, ...seeds];
}

export interface AppliedWorkspace {
  nextState: PersistedState;
  /** Keys whose seed fallback is still owed because the curriculum was not loaded yet. */
  pendingSeedKeys: SeedFillKey[];
}

export interface AppliedSnapshot extends AppliedWorkspace {
  syncedStudents: StudentRecord[] | null;
}

export function applyWorkspaceSnapshot(
  prev: PersistedState,
  data: WorkspaceSyncPayload,
  initialSession: InitialSessionHint,
  seeds: CurriculumSeed | null
): AppliedSnapshot {
  if (data.workspace && typeof data.workspace === "object") {
    const ws = data.workspace as Partial<PersistedState>;
    const archivedLessons = Array.isArray(ws.archivedLessonIds)
      ? ws.archivedLessonIds
      : [];
    const archivedPuzzles = Array.isArray(ws.archivedPuzzleIds)
      ? ws.archivedPuzzleIds
      : [];
    const baseStudents = Array.isArray(ws.students) ? ws.students : prev.students;
    const nextStudents = baseStudents.map((s) => {
      const updated: StudentRecord = {
        ...s,
        lastActive: formatRelativeLastActive(s.lastActiveDate, s.lastActive),
      };
      if (
        data.aiQuota &&
        initialSession.studentId &&
        s.id === initialSession.studentId
      ) {
        updated.aiCoachQuotaUsedToday = data.aiQuota.used;
        updated.aiCoachDailyLimit = data.aiQuota.limit;
      }
      return updated;
    });

    return {
      syncedStudents: baseStudents,
      pendingSeedKeys: seeds
        ? []
        : ALL_SEED_FILL_KEYS.filter((key) => ws[key] === undefined || ws[key] === null),
      nextState: {
        ...prev,
        ...ws,
        role: initialSession.role,
        activeStudentId:
          initialSession.role === "student"
            ? initialSession.studentId ?? initialSession.id
            : nextStudents.some((s) => s.id === prev.activeStudentId)
              ? prev.activeStudentId
              : nextStudents[0]?.id ?? "",
        archivedLessonIds: archivedLessons,
        archivedPuzzleIds: archivedPuzzles,
        lessons: mergeLessonsWithSeeds(ws.lessons, archivedLessons, seeds?.lessons ?? []),
        puzzles: mergePuzzlesWithSeeds(ws.puzzles, archivedPuzzles, seeds?.puzzles ?? []),
        drills: seeds?.drills ?? prev.drills,
        students: nextStudents,
        classes: ws.classes ?? prev.classes,
        coaches: ws.coaches ?? prev.coaches,
        assignments: ws.assignments ?? prev.assignments,
        auditLogs:
          initialSession.role === "admin"
            ? ws.auditLogs?.length
              ? ws.auditLogs
              : prev.auditLogs
            : [],
      },
    };
  }

  if (data.aiQuota && initialSession.studentId) {
    return {
      syncedStudents: null,
      pendingSeedKeys: [],
      nextState: {
        ...prev,
        globalAiDailyLimit: data.aiQuota.limit,
        students: prev.students.map((s) =>
          s.id === initialSession.studentId
            ? {
                ...s,
                aiCoachQuotaUsedToday: data.aiQuota!.used,
                aiCoachDailyLimit: data.aiQuota!.limit,
              }
            : s
        ),
      },
    };
  }

  return { syncedStudents: null, pendingSeedKeys: [], nextState: prev };
}

/** Replays a local mirror into state; the mirror may be a legacy full copy or a compact pending slice. */
export function applyLocalMirror(
  prev: PersistedState,
  parsed: StoredMirror,
  initialSession: InitialSessionHint,
  seeds: CurriculumSeed | null
): AppliedWorkspace {
  const archivedLessons = Array.isArray(parsed.archivedLessonIds)
    ? parsed.archivedLessonIds
    : [];
  const archivedPuzzles = Array.isArray(parsed.archivedPuzzleIds)
    ? parsed.archivedPuzzleIds
    : [];
  const hasEntries = (value: unknown): boolean => Array.isArray(value) && value.length > 0;
  return {
    pendingSeedKeys: seeds
      ? []
      : [
          ...(hasEntries(parsed.classes) ? [] : ["classes" as const]),
          ...(hasEntries(parsed.coaches) ? [] : ["coaches" as const]),
          ...(parsed.assignments === undefined || parsed.assignments === null ? ["assignments" as const] : []),
        ],
    nextState: {
      ...prev,
      role: parsed.role ?? prev.role,
      activeStudentId: parsed.activeStudentId ?? prev.activeStudentId,
      globalAiDailyLimit: parsed.globalAiDailyLimit ?? prev.globalAiDailyLimit,
      archivedLessonIds: archivedLessons,
      archivedPuzzleIds: archivedPuzzles,
      lessons: mergeLessonsWithSeeds(parsed.lessons, archivedLessons, seeds?.lessons ?? []),
      puzzles: mergePuzzlesWithSeeds(parsed.puzzles, archivedPuzzles, seeds?.puzzles ?? []),
      drills: seeds?.drills ?? prev.drills,
      students: mergeMirrorStudents(parsed, prev.students, initialSession),
      classes: parsed.classes?.length ? parsed.classes : prev.classes,
      coaches: parsed.coaches?.length ? parsed.coaches : prev.coaches,
      assignments: parsed.assignments ?? prev.assignments,
      auditLogs:
        initialSession.role === "admin" && parsed.auditLogs?.length
          ? parsed.auditLogs
          : [],
    },
  };
}

/** Fills in the seed curriculum once its chunk arrives, honouring what the server already supplied. */
export function applyCurriculumSeeds(
  prev: PersistedState,
  seeds: CurriculumSeed,
  pendingSeedKeys: readonly SeedFillKey[]
): PersistedState {
  const fill = new Set(pendingSeedKeys);
  return {
    ...prev,
    lessons: mergeLessonsWithSeeds(prev.lessons, prev.archivedLessonIds, seeds.lessons),
    puzzles: mergePuzzlesWithSeeds(prev.puzzles, prev.archivedPuzzleIds, seeds.puzzles),
    drills: seeds.drills,
    classes: fill.has("classes") ? seeds.classes : prev.classes,
    coaches: fill.has("coaches") ? seeds.coaches : prev.coaches,
    assignments: fill.has("assignments") ? seeds.assignments : prev.assignments,
    auditLogs: replaceInitAuditLog(prev.auditLogs, seeds.initAuditLog),
  };
}
