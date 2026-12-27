"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { WorkspaceSnapshotPayload } from "@/lib/workspace-snapshot";
import {
  computeUpdatedStreak,
  formatRelativeLastActive,
  todayWibIso,
} from "@/lib/security";
import {
  createEmptyThemeStats,
  type Assignment,
  type BoardTheme,
  type ClassRoom,
  type CoachProfile,
  type Lesson,
  type PuzzleTheme,
  type StudentRecord,
  type TacticalPuzzle,
  type UserRole,
  type VisionMode,
} from "@/types/ssci";
import {
  ALL_SEED_FILL_KEYS,
  DEFAULT_PREFS,
  applyAuditedPuzzles,
  applyCurriculumSeeds,
  applyLocalMirror,
  applyWorkspaceSnapshot,
  auditPuzzle,
  buildCurriculumSeed,
  createBaseState,
  isMirrorUsable,
  mergeLessonsWithSeeds,
  mergePuzzlesWithSeeds,
  parseStoredPrefs,
  prepareWorkspaceSave,
  readLocalMirror,
  runTimeSliced,
} from "@/lib/store-helpers";
import type {
  CurriculumSeed,
  InitialSessionHint,
  LocalMirror,
  PersistedState,
  PuzzleAuditProgress,
  PuzzleAuditSummary,
  PuzzleVerifier,
  SeedFillKey,
  StorageMode,
  SyncStatus,
  UserLocalPrefs,
  WorkspaceSyncPayload,
} from "@/lib/store-helpers";

export type { AuditLogEntry, InitialSessionHint } from "@/lib/store-helpers";

const STORAGE_KEY = "ssci_learn_state_v5";
const PREFS_KEY = "ssci_learn_user_prefs_v4";

// ============================ CONTEXTS ============================
// Split so that a save-status, preference or audit-progress change re-renders only the
// consumers that read it, instead of every `useSsci()` consumer including the shell.

interface WorkspaceContextValue extends PersistedState {
  activeStudent: StudentRecord;
  activeClass: ClassRoom;
  workspaceReady: boolean;
  workspaceLoadFailed: boolean;
  retryWorkspaceLoad: () => void;
  setRole: (role: UserRole) => void;
  setActiveStudentId: (id: string) => void;
  syncAiQuotaFromServer: (used: number, limit: number) => void;
  completeLesson: (lessonId: string, stars: number, xpReward: number) => void;
  recordPuzzleAttempt: (
    puzzle: TacticalPuzzle,
    solvedCleanly: boolean,
    starsEarned?: number
  ) => void;
  recordPuzzleRushScore: (score: number, xpReward?: number) => void;
  completePlacementQuiz: (estimatedRating: number) => void;
  recordRetryBlunderSolved: (xpReward?: number) => void;
  recordSrsReviewCompleted: (xpReward?: number) => void;
  recordVisionSession: (mode: VisionMode, score: number, xpReward?: number) => void;
  /** Runs incrementally and resolves with the true counts once every puzzle has been checked. */
  auditAllPuzzles: () => Promise<PuzzleAuditSummary>;
  completeDrill: (drillId: string, xpReward: number) => void;
  recordSparringWin: (botId: string, xpReward?: number) => void;
  consumeAiCoachQuota: () => boolean;
  createAssignment: (input: Omit<Assignment, "id" | "createdAt">) => void;
  deleteAssignment: (assignmentId: string) => void;
  createCustomLesson: (input: Omit<Lesson, "id" | "source">) => void;
  deleteLesson: (lessonId: string) => void;
  createCustomPuzzle: (
    input: Omit<TacticalPuzzle, "id" | "source"> & {
      source?: TacticalPuzzle["source"];
    }
  ) => void;
  updatePuzzle: (
    puzzleId: string,
    patch: Partial<Omit<TacticalPuzzle, "id">>
  ) => void;
  deletePuzzle: (puzzleId: string) => void;
  addStudent: (
    name: string,
    username: string,
    age: number,
    classId: string,
    customId?: string
  ) => void;
  deleteStudentByUsername: (username: string) => void;
  moveStudentClass: (studentId: string, classId: string) => void;
  createClassRoom: (input: Omit<ClassRoom, "id">) => void;
  updateClassRoom: (id: string, patch: Partial<Omit<ClassRoom, "id">>) => void;
  deleteClassRoom: (id: string) => void;
  createCoach: (input: Omit<CoachProfile, "id">) => void;
  updateCoach: (id: string, patch: Partial<Omit<CoachProfile, "id">>) => void;
  deleteCoach: (id: string) => void;
  setGlobalAiQuota: (limit: number) => void;
  resetWeeklyLeaderboard: () => void;
  addAuditLog: (actor: string, action: string, detail: string) => void;
  restoreSchoolBackup: (payload: Partial<PersistedState>) => {
    ok: boolean;
    message: string;
  };
  resetDemoData: () => void;
}

export interface SsciPrefsContextValue {
  soundMuted: boolean;
  ttsEnabled: boolean;
  boardTheme: BoardTheme;
  toggleSoundMuted: () => void;
  toggleTtsEnabled: () => void;
  setBoardTheme: (theme: BoardTheme) => void;
}

export interface SsciSyncContextValue {
  syncStatus: SyncStatus;
  retryWorkspaceSync: () => void;
}

export interface SsciStorageModeContextValue {
  storageMode: StorageMode;
}

export interface SsciPuzzleAuditContextValue {
  puzzleAudit: PuzzleAuditProgress | null;
  cancelPuzzleAudit: () => void;
}

/** What the workspace provider needs from the sync provider; stable across status changes. */
interface SsciSyncActionsContextValue {
  setSyncStatus: (status: SyncStatus) => void;
  syncAttempt: number;
}

/** The shape `useSsci()` has always exposed, minus the save status (see `useSsciSyncStatus`). */
type SsciContextValue = WorkspaceContextValue &
  SsciPrefsContextValue &
  SsciStorageModeContextValue;

const SsciContext = createContext<WorkspaceContextValue | null>(null);
const SsciPrefsContext = createContext<SsciPrefsContextValue | null>(null);
const SsciSyncContext = createContext<SsciSyncContextValue | null>(null);
const SsciSyncActionsContext = createContext<SsciSyncActionsContextValue | null>(null);
const SsciStorageModeContext = createContext<SsciStorageModeContextValue | null>(null);
const SsciPuzzleAuditContext = createContext<SsciPuzzleAuditContextValue | null>(null);

// ============================ ON-DEMAND MODULES ============================
// The seed curriculum (~160 kB minified) and the chess verifier (chess.js + alpha-beta)
// used to be static imports here and landed in the first-load JS of every signed-in
// route. Both are fetched only when actually needed.

let curriculumSeed: CurriculumSeed | null = null;
let curriculumPromise: Promise<CurriculumSeed> | null = null;

function loadCurriculum(): Promise<CurriculumSeed> {
  curriculumPromise ??= import(/* webpackPrefetch: true */ "@/data/curriculum")
    .then((module) => (curriculumSeed = buildCurriculumSeed(module)))
    .catch((error: unknown) => {
      // Do not cache a failed chunk load: "Muat Ulang Data" must be able to retry it.
      curriculumPromise = null;
      throw error;
    });
  return curriculumPromise;
}

let verifierPromise: Promise<PuzzleVerifier> | null = null;

function loadPuzzleVerifier(): Promise<PuzzleVerifier> {
  verifierPromise ??= import("@/lib/puzzle-validator")
    .then((module) => ({
      validatePuzzleFide: module.validatePuzzleFide,
      verifyPuzzleTacticsSync: module.verifyPuzzleTacticsSync,
    }))
    .catch((error: unknown) => {
      verifierPromise = null;
      throw error;
    });
  return verifierPromise;
}

function writeLocalMirror(mirror: LocalMirror): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(mirror));
  } catch {
    // Server persistence proceeds even if local storage is unavailable.
  }
}

function clearLocalMirror(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}

const EMPTY_STUDENT: StudentRecord = {
  id: "", username: "", name: "Siswa SSCI", age: 0, classId: "",
  xp: 0, weeklyXp: 0, streak: 0, streakFreezeLeft: 0, puzzleRating: 600,
  lastActive: "", completedLessons: {}, solvedPuzzleIds: [], completedDrillIds: [],
  themeStats: createEmptyThemeStats(), assignmentProgress: {}, earnedBadgeIds: [],
  aiCoachQuotaUsedToday: 0, aiCoachDailyLimit: 8,
};

function applyActivityStreak(stu: StudentRecord): Pick<
  StudentRecord,
  "streak" | "longestStreak" | "streakFreezeLeft" | "lastActiveDate" | "lastActive"
> {
  const today = todayWibIso();
  const next = computeUpdatedStreak({
    currentStreak: stu.streak,
    streakFreezeLeft: stu.streakFreezeLeft,
    lastActiveDate: stu.lastActiveDate,
    todayIso: today,
  });
  return {
    streak: next.streak,
    longestStreak: Math.max(stu.longestStreak ?? stu.streak, next.streak),
    streakFreezeLeft: next.streakFreezeLeft,
    lastActiveDate: next.lastActiveDate,
    lastActive: formatRelativeLastActive(next.lastActiveDate, "Hari ini", today),
  };
}

function syncBadgesAndAssignments(
  stu: StudentRecord,
  assignments: Assignment[]
): StudentRecord {
  const badges = new Set(stu.earnedBadgeIds);
  if (Object.keys(stu.completedLessons).length >= 1) {
    badges.add("badge-first-lesson");
  }
  if (stu.streak >= 3) {
    badges.add("badge-streak-3");
  }
  if (stu.solvedPuzzleIds.length >= 5) {
    badges.add("badge-tactics-5");
  }
  if (stu.solvedPuzzleIds.length >= 100) {
    badges.add("badge-century-tactician");
  }
  if ((stu.themeStats?.defensiveMove?.solved ?? 0) >= 3) {
    badges.add("badge-defense-master");
  }
  const endgameCompleted = Object.keys(stu.completedLessons).filter((id) =>
    ["lesson-rook-mate", "lesson-pawn-endgame", "lesson-rule-of-square", "lesson-philidor-lucena"].includes(id)
  ).length;
  if (endgameCompleted >= 2) {
    badges.add("badge-endgame-master");
  }
  const totalSparringWins = Object.values(stu.sparringWins ?? {}).reduce(
    (a, b) => a + b,
    0
  );
  if (stu.completedDrillIds.length >= 1 || totalSparringWins >= 1) {
    badges.add("badge-bot-slayer");
  }

  let bonusXp = 0;
  const nextAsgProgress = { ...stu.assignmentProgress };
  for (const asg of assignments) {
    if (asg.classId !== stu.classId) continue;
    const prev = nextAsgProgress[asg.id] ?? {
      lessonDone: false,
      puzzlesDone: 0,
      solvedPuzzleIds: [],
      drillDone: false,
      completed: false,
    };
    const lessonDone = !asg.lessonId || Boolean(stu.completedLessons[asg.lessonId]);
    const drillDone = !asg.drillId || stu.completedDrillIds.includes(asg.drillId);
    const puzzlesOk = prev.puzzlesDone >= asg.puzzleTargetCount;
    const srsOk = !asg.srsTargetCount || (prev.srsDone ?? 0) >= asg.srsTargetCount;
    const retryOk =
      !asg.retryBlunderTarget ||
      (prev.retryBlundersDone ?? 0) >= asg.retryBlunderTarget;
    const visionOk =
      !asg.visionMinScore || (prev.visionBestScore ?? 0) >= asg.visionMinScore;
    const isNowComplete =
      lessonDone && drillDone && puzzlesOk && srsOk && retryOk && visionOk;

    if (isNowComplete && !prev.completed) {
      bonusXp += asg.xpBonus;
      badges.add("badge-homework-hero");
    }

    nextAsgProgress[asg.id] = {
      ...prev,
      lessonDone,
      drillDone,
      completed: isNowComplete || prev.completed,
    };
  }

  return {
    ...stu,
    xp: stu.xp + bonusXp,
    weeklyXp: stu.weeklyXp + bonusXp,
    lastActive: formatRelativeLastActive(stu.lastActiveDate, stu.lastActive),
    assignmentProgress: nextAsgProgress,
    earnedBadgeIds: Array.from(badges),
  };
}

function nowStamp(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

// ============================ LOCAL PREFERENCES ============================

function LocalPrefsProvider({ children }: { children: React.ReactNode }) {
  const [prefs, setPrefs] = useState<UserLocalPrefs>(DEFAULT_PREFS);
  // The write effect runs in the very commit that reads localStorage, while `prefs` still
  // holds the defaults. Skip it until that read has completed, otherwise the stored
  // preferences are overwritten before they are ever applied.
  const [prefsRead, setPrefsRead] = useState(false);

  useEffect(() => {
    let stored: UserLocalPrefs | null = null;
    try {
      stored = parseStoredPrefs(window.localStorage.getItem(PREFS_KEY));
    } catch {
      // Storage unavailable: keep defaults.
    }
    setPrefsRead(true);
    if (stored) setPrefs(stored);
  }, []);

  useEffect(() => {
    if (!prefsRead) return;
    try {
      window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    } catch {
      // ignore
    }
  }, [prefs, prefsRead]);

  const toggleSoundMuted = useCallback(() => {
    setPrefs((p) => ({ ...p, soundMuted: !p.soundMuted }));
  }, []);

  const toggleTtsEnabled = useCallback(() => {
    setPrefs((p) => ({ ...p, ttsEnabled: !p.ttsEnabled }));
  }, []);

  const setBoardTheme = useCallback((boardTheme: BoardTheme) => {
    setPrefs((p) => ({ ...p, boardTheme }));
  }, []);

  const value = useMemo<SsciPrefsContextValue>(
    () => ({
      soundMuted: prefs.soundMuted,
      ttsEnabled: prefs.ttsEnabled,
      boardTheme: prefs.boardTheme,
      toggleSoundMuted,
      toggleTtsEnabled,
      setBoardTheme,
    }),
    [prefs.soundMuted, prefs.ttsEnabled, prefs.boardTheme, toggleSoundMuted, toggleTtsEnabled, setBoardTheme]
  );

  return <SsciPrefsContext.Provider value={value}>{children}</SsciPrefsContext.Provider>;
}

// ============================ SAVE STATUS ============================

function SyncStatusProvider({ children }: { children: React.ReactNode }) {
  const [syncStatus, setSyncStatus] = useState<SyncStatus>("idle");
  const [syncAttempt, setSyncAttempt] = useState(0);
  const retryWorkspaceSync = useCallback(
    () => setSyncAttempt((value) => value + 1),
    []
  );
  // The workspace provider only consumes the actions context, whose value changes on an
  // explicit retry but never on a status change.
  const actions = useMemo<SsciSyncActionsContextValue>(
    () => ({ setSyncStatus, syncAttempt }),
    [syncAttempt]
  );
  const value = useMemo<SsciSyncContextValue>(
    () => ({ syncStatus, retryWorkspaceSync }),
    [syncStatus, retryWorkspaceSync]
  );

  return (
    <SsciSyncActionsContext.Provider value={actions}>
      <SsciSyncContext.Provider value={value}>{children}</SsciSyncContext.Provider>
    </SsciSyncActionsContext.Provider>
  );
}

// ============================ WORKSPACE ============================

function WorkspaceProvider({
  children,
  initialSession = null,
  initialWorkspace = null,
}: {
  children: React.ReactNode;
  initialSession?: InitialSessionHint | null;
  initialWorkspace?: WorkspaceSnapshotPayload | null;
}) {
  const initialApplied = useMemo(() => {
    const base = createBaseState(curriculumSeed, initialSession);
    if (initialWorkspace && initialSession) {
      return applyWorkspaceSnapshot(base, initialWorkspace, initialSession, curriculumSeed);
    }
    return {
      nextState: base,
      syncedStudents: null,
      pendingSeedKeys: [...ALL_SEED_FILL_KEYS] as SeedFillKey[],
    };
  }, [initialSession, initialWorkspace]);

  const [state, setState] = useState<PersistedState>(initialApplied.nextState);
  const [hydrated, setHydrated] = useState(
    () => Boolean(initialWorkspace && initialSession)
  );
  // Views wait for the seed curriculum as well as for the server data.
  const [curriculumReady, setCurriculumReady] = useState(() => curriculumSeed !== null);
  const [curriculumLoadFailed, setCurriculumLoadFailed] = useState(false);
  const [storageMode, setStorageMode] = useState<StorageMode>(
    () => initialWorkspace?.storageMode ?? "local-server-json"
  );

  const [workspaceLoadFailed, setWorkspaceLoadFailed] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [puzzleAudit, setPuzzleAudit] = useState<PuzzleAuditProgress | null>(null);

  const syncActions = useContext(SsciSyncActionsContext);
  if (!syncActions) throw new Error("useSsci must be used inside SsciProvider");
  const { setSyncStatus, syncAttempt } = syncActions;

  const retryWorkspaceLoad = useCallback(
    () => setLoadAttempt((value) => value + 1),
    []
  );
  const revision = useRef(0);
  const savedRevision = useRef(0);
  const saveQueue = useRef<Promise<void>>(Promise.resolve());
  const lastSavedStudents = useRef<StudentRecord[]>(
    initialApplied.syncedStudents ?? []
  );
  // Which slices still owe their seed fallback because the curriculum chunk was not loaded yet.
  const pendingSeedKeys = useRef<readonly SeedFillKey[]>(initialApplied.pendingSeedKeys);
  const mounted = useRef(true);
  const auditRun = useRef<Promise<PuzzleAuditSummary> | null>(null);
  const auditStop = useRef(false);
  const stateRef = useRef(state);
  stateRef.current = state;

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      auditStop.current = true;
    };
  }, []);

  // 0. Merge the seed curriculum once its chunk arrives. It is re-merged on top of whatever
  // the server already supplied, so snapshot and curriculum may arrive in either order.
  useEffect(() => {
    if (curriculumSeed) {
      setCurriculumReady(true);
      return;
    }
    let cancelled = false;
    setCurriculumLoadFailed(false);
    loadCurriculum()
      .then((seeds) => {
        if (cancelled) return;
        setState((prev) => applyCurriculumSeeds(prev, seeds, pendingSeedKeys.current));
        setCurriculumReady(true);
      })
      .catch(() => {
        if (!cancelled) setCurriculumLoadFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [loadAttempt]);

  // 1. Hydrate workspace ONLY from server when authenticated (skip redundant fetch when SSR snapshot exists!)
  useEffect(() => {
    let cancelled = false;
    setWorkspaceLoadFailed(false);
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved) {
        if (!initialSession) {
          window.localStorage.removeItem(STORAGE_KEY);
        } else {
          const parsed = readLocalMirror(saved);
          if (parsed && !isMirrorUsable(parsed, initialSession)) {
            window.localStorage.removeItem(STORAGE_KEY);
          } else if (parsed && !initialWorkspace) {
            setState((prev) => {
              const applied = applyLocalMirror(prev, parsed, initialSession, curriculumSeed);
              pendingSeedKeys.current = applied.pendingSeedKeys;
              return applied.nextState;
            });
          }
        }
      }
    } catch {
      // Ignore corrupt storage
    }

    if (!initialSession) {
      setHydrated(true);
      return;
    }

    if (initialWorkspace && loadAttempt === 0) {
      setHydrated(true);
      return;
    }

    fetch("/api/state/sync", { cache: "no-store" })
      .then((res) => {
        if (!res.ok) throw new Error("Workspace load failed");
        return res.json();
      })
      .then((data: WorkspaceSyncPayload | null) => {
        if (cancelled || !data) return;
        if (data.storageMode) setStorageMode(data.storageMode);
        const seeds = curriculumSeed;
        setState((prev) => {
          const applied = applyWorkspaceSnapshot(prev, data, initialSession, seeds);
          if (applied.syncedStudents) {
            lastSavedStudents.current = applied.syncedStudents;
          }
          pendingSeedKeys.current = applied.pendingSeedKeys;
          return applied.nextState;
        });
      })
      .then(() => { if (!cancelled) setHydrated(true); })
      .catch(() => { if (!cancelled) setWorkspaceLoadFailed(true); });

    return () => {
      cancelled = true;
    };
  }, [initialSession, initialWorkspace, loadAttempt]);

  // Only the pending slice is mirrored while a save is in flight (own record for students,
  // changed slice for staff); the server owns the data afterwards, so the mirror is dropped.
  useEffect(() => {
    if (!hydrated || !initialSession || revision.current === savedRevision.current) return;
    const currentRevision = revision.current;
    const timer = setTimeout(() => {
      saveQueue.current = saveQueue.current.then(async () => {
        if (currentRevision !== revision.current || savedRevision.current === currentRevision) return;
        const prepared = prepareWorkspaceSave({
          state,
          session: initialSession,
          seedPuzzleIds: curriculumSeed?.puzzleIds ?? null,
          lastSavedStudents: lastSavedStudents.current,
        });
        if (!prepared) return;

        setSyncStatus("saving");
        writeLocalMirror(prepared.mirror);
        try {
          const res = await fetch("/api/state/sync", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(prepared.body),
          });
          if (!res.ok) throw new Error("Workspace save failed");
          savedRevision.current = currentRevision;
          if (initialSession.role === "admin") lastSavedStudents.current = state.students;
          // Newer edits are still queued behind this save: keep their pending mirror.
          if (currentRevision === revision.current) clearLocalMirror();
          setSyncStatus("saved");
        } catch {
          if (currentRevision === revision.current) setSyncStatus("error");
        }
      });
    }, 350);
    return () => clearTimeout(timer);
  }, [state, hydrated, initialSession, syncAttempt, setSyncStatus]);

  const mutateState = useCallback(
    (updater: (prev: PersistedState) => PersistedState) => {
      revision.current += 1;
      setState(updater);
    },
    []
  );

  const updateActiveStudent = useCallback(
    (updater: (stu: StudentRecord, allAsg: Assignment[]) => StudentRecord) => {
      mutateState((prev) => ({
        ...prev,
        students: prev.students.map((s) =>
          s.id === prev.activeStudentId
            ? syncBadgesAndAssignments(
                updater(s, prev.assignments),
                prev.assignments
              )
            : s
        ),
      }));
    },
    [mutateState]
  );

  const setRole = useCallback((role: UserRole) => {
    setState((prev) => (prev.role === role ? prev : { ...prev, role }));
  }, []);

  const setActiveStudentId = useCallback((activeStudentId: string) => {
    setState((prev) =>
      prev.activeStudentId === activeStudentId ? prev : { ...prev, activeStudentId }
    );
  }, []);

  const syncAiQuotaFromServer = useCallback((used: number, limit: number) => {
    setState((prev) => ({
      ...prev,
      globalAiDailyLimit: limit,
      students: prev.students.map((s) =>
        s.id === prev.activeStudentId
          ? { ...s, aiCoachQuotaUsedToday: used, aiCoachDailyLimit: limit }
          : s
      ),
    }));
  }, []);

  const addAuditLog = useCallback(
    (actor: string, action: string, detail: string) => {
      mutateState((prev) => ({
        ...prev,
        auditLogs: [
          {
            id: `log-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
            timestamp: nowStamp(),
            actor,
            action,
            detail,
          },
          ...prev.auditLogs,
        ].slice(0, 80),
      }));
    },
    [mutateState]
  );

  const completeLesson = useCallback(
    (lessonId: string, stars: number, xpReward: number) => {
      updateActiveStudent((stu) => {
        const existing = stu.completedLessons[lessonId];
        const earnedXp = existing ? Math.round(xpReward * 0.25) : xpReward;
        const bestStars = Math.max(existing?.stars ?? 0, stars);
        return {
          ...stu,
          ...applyActivityStreak(stu),
          xp: stu.xp + earnedXp,
          weeklyXp: stu.weeklyXp + earnedXp,
          completedLessons: {
            ...stu.completedLessons,
            [lessonId]: {
              stars: bestStars,
              completedAt: todayWibIso(),
            },
          },
        };
      });
    },
    [updateActiveStudent]
  );

  const recordPuzzleAttempt = useCallback(
    (puzzle: TacticalPuzzle, solvedCleanly: boolean, starsEarned = 0) => {
      const targetStudentId = stateRef.current.activeStudentId;
      updateActiveStudent((stu, assignments) => {
        const themeKey: PuzzleTheme = puzzle.theme;
        const prevTheme = stu.themeStats[themeKey] ?? { attempts: 0, solved: 0 };
        const alreadySolved = stu.solvedPuzzleIds.includes(puzzle.id);
        const isSolved = solvedCleanly || starsEarned >= 1;

        // Exact calibrated rating delta matching PuzzlesView toast (3★=+14, 2★=+6, 1★=0, fail=-8)
        const ratingDelta =
          starsEarned >= 3 || solvedCleanly
            ? 14
            : starsEarned === 2
            ? 6
            : starsEarned === 1
            ? 0
            : -8;
        const xpGain =
          starsEarned >= 3 || solvedCleanly
            ? alreadySolved
              ? 5
              : 15
            : isSolved
            ? 8
            : 2;

        // Count ONLY UNIQUE puzzles per assignment so repeating 1 puzzle 5x can't cheese homework!
        const nextAsgProgress = { ...stu.assignmentProgress };
        if (isSolved) {
          for (const asg of assignments) {
            if (asg.classId !== stu.classId) continue;
            if (!asg.puzzleTheme || asg.puzzleTheme === puzzle.theme) {
              const cur = nextAsgProgress[asg.id] ?? {
                lessonDone: false,
                puzzlesDone: 0,
                solvedPuzzleIds: [],
                drillDone: false,
                completed: false,
              };
              const seen = new Set(cur.solvedPuzzleIds ?? []);
              const isNewForAsg = !seen.has(puzzle.id);
              if (isNewForAsg) seen.add(puzzle.id);
              nextAsgProgress[asg.id] = {
                ...cur,
                solvedPuzzleIds: Array.from(seen),
                puzzlesDone: isNewForAsg
                  ? Math.min(asg.puzzleTargetCount, cur.puzzlesDone + 1)
                  : cur.puzzlesDone,
              };
            }
          }
        }

        const prevStars = stu.puzzleStars?.[puzzle.id] ?? 0;
        const bestStars = Math.max(prevStars, starsEarned);

        return {
          ...stu,
          ...applyActivityStreak(stu),
          xp: stu.xp + xpGain,
          weeklyXp: stu.weeklyXp + xpGain,
          puzzleRating: Math.max(400, stu.puzzleRating + ratingDelta),
          solvedPuzzleIds:
            isSolved && !alreadySolved
              ? [...stu.solvedPuzzleIds, puzzle.id]
              : stu.solvedPuzzleIds,
          puzzleStars: isSolved
            ? { ...(stu.puzzleStars ?? {}), [puzzle.id]: bestStars }
            : stu.puzzleStars,
          themeStats: {
            ...stu.themeStats,
            [themeKey]: {
              attempts: prevTheme.attempts + 1,
              solved: prevTheme.solved + (isSolved ? 1 : 0),
            },
          },
          assignmentProgress: nextAsgProgress,
        };
      });

      // Automatically enqueue wrong or hinted puzzles into Spaced Repetition Mistake Bank (SRS)
      if (!solvedCleanly && initialSession) {
        fetch("/api/srs/due", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            studentId: targetStudentId,
            sourceType: "curriculum_puzzle",
            sourceId: puzzle.id,
            sourceLabel: `Puzzle: ${puzzle.title}`,
            theme: puzzle.theme,
            fen: puzzle.fen,
            solutionMoves: puzzle.moves,
            orientation: puzzle.orientation,
            hint: puzzle.hint,
            explanation: puzzle.explanation,
            dueImmediately: true,
          }),
        }).catch(() => {});
      }
    },
    [updateActiveStudent, initialSession]
  );

  const recordPuzzleRushScore = useCallback(
    (score: number, xpReward = 20) => {
      updateActiveStudent((stu) => ({
        ...stu,
        ...applyActivityStreak(stu),
        xp: stu.xp + xpReward,
        weeklyXp: stu.weeklyXp + xpReward,
        puzzleRushBest: Math.max(stu.puzzleRushBest ?? 0, score),
      }));
    },
    [updateActiveStudent]
  );

  const completePlacementQuiz = useCallback(
    (estimatedRating: number) => {
      const clamped = Math.max(500, Math.min(1400, Math.round(estimatedRating)));
      updateActiveStudent((stu) => ({
        ...stu,
        ...applyActivityStreak(stu),
        puzzleRating: clamped,
        placementDone: true,
        xp: stu.xp + 25,
        weeklyXp: stu.weeklyXp + 25,
      }));
    },
    [updateActiveStudent]
  );

  const recordRetryBlunderSolved = useCallback(
    (xpReward = 15) => {
      updateActiveStudent((stu, assignments) => {
        const nextAsgProgress = { ...stu.assignmentProgress };
        for (const asg of assignments) {
          if (asg.classId !== stu.classId || !asg.retryBlunderTarget) continue;
          const cur = nextAsgProgress[asg.id] ?? {
            lessonDone: false,
            puzzlesDone: 0,
            drillDone: false,
            completed: false,
          };
          nextAsgProgress[asg.id] = {
            ...cur,
            retryBlundersDone: (cur.retryBlundersDone ?? 0) + 1,
          };
        }
        return {
          ...stu,
          ...applyActivityStreak(stu),
          xp: stu.xp + xpReward,
          weeklyXp: stu.weeklyXp + xpReward,
          assignmentProgress: nextAsgProgress,
        };
      });
    },
    [updateActiveStudent]
  );

  const recordSrsReviewCompleted = useCallback(
    (xpReward = 15) => {
      updateActiveStudent((stu, assignments) => {
        const nextAsgProgress = { ...stu.assignmentProgress };
        for (const asg of assignments) {
          if (asg.classId !== stu.classId || !asg.srsTargetCount) continue;
          const cur = nextAsgProgress[asg.id] ?? {
            lessonDone: false,
            puzzlesDone: 0,
            drillDone: false,
            completed: false,
          };
          nextAsgProgress[asg.id] = {
            ...cur,
            srsDone: (cur.srsDone ?? 0) + 1,
          };
        }
        return {
          ...stu,
          ...applyActivityStreak(stu),
          xp: stu.xp + xpReward,
          weeklyXp: stu.weeklyXp + xpReward,
          assignmentProgress: nextAsgProgress,
        };
      });
    },
    [updateActiveStudent]
  );

  const recordVisionSession = useCallback(
    (_mode: VisionMode, score: number, xpReward = 15) => {
      updateActiveStudent((stu, assignments) => {
        const nextAsgProgress = { ...stu.assignmentProgress };
        for (const asg of assignments) {
          if (asg.classId !== stu.classId || !asg.visionMinScore) continue;
          const cur = nextAsgProgress[asg.id] ?? {
            lessonDone: false,
            puzzlesDone: 0,
            drillDone: false,
            completed: false,
          };
          nextAsgProgress[asg.id] = {
            ...cur,
            visionBestScore: Math.max(cur.visionBestScore ?? 0, score),
          };
        }
        return {
          ...stu,
          ...applyActivityStreak(stu),
          xp: stu.xp + xpReward,
          weeklyXp: stu.weeklyXp + xpReward,
          assignmentProgress: nextAsgProgress,
        };
      });
    },
    [updateActiveStudent]
  );

  // "Audit Semua Puzzle": a depth-3 search per puzzle costs hundreds of milliseconds, so the
  // loop yields to the browser between puzzles (progress is exposed via useSsciPuzzleAudit)
  // instead of blocking the tab for the whole bank. Results are committed once at the end,
  // so the debounced save never uploads a half-audited bank.
  const auditAllPuzzles = useCallback((): Promise<PuzzleAuditSummary> => {
    // One run at a time: a second click joins the audit already in progress.
    if (auditRun.current) return auditRun.current;
    auditStop.current = false;
    const run = (async () => {
      const puzzles = stateRef.current.puzzles;
      let passed = 0;
      let flagged = 0;
      const verifier = await loadPuzzleVerifier();
      const { results } = await runTimeSliced(
        puzzles,
        (puzzle) => {
          const outcome = auditPuzzle(puzzle, verifier);
          if (outcome.passed) passed++;
          else flagged++;
          return outcome.puzzle;
        },
        {
          onProgress: (done) => {
            if (mounted.current) {
              setPuzzleAudit({ done, total: puzzles.length, passed, flagged });
            }
          },
          shouldCancel: () => auditStop.current,
        }
      );
      if (mounted.current) {
        if (results.length > 0) {
          mutateState((prev) => applyAuditedPuzzles(prev, results));
        }
        setPuzzleAudit(null);
      }
      return { total: puzzles.length, passed, flagged };
    })();
    const settle = () => {
      auditRun.current = null;
    };
    run.then(settle, settle);
    return run;
  }, [mutateState]);

  const cancelPuzzleAudit = useCallback(() => {
    auditStop.current = true;
  }, []);

  const completeDrill = useCallback(
    (drillId: string, xpReward: number) => {
      updateActiveStudent((stu) => {
        const already = stu.completedDrillIds.includes(drillId);
        const gain = already ? Math.round(xpReward * 0.4) : xpReward;
        return {
          ...stu,
          ...applyActivityStreak(stu),
          xp: stu.xp + gain,
          weeklyXp: stu.weeklyXp + gain,
          completedDrillIds: already
            ? stu.completedDrillIds
            : [...stu.completedDrillIds, drillId],
        };
      });
    },
    [updateActiveStudent]
  );

  const recordSparringWin = useCallback(
    (botId: string, xpReward = 30) => {
      updateActiveStudent((stu) => ({
        ...stu,
        ...applyActivityStreak(stu),
        xp: stu.xp + xpReward,
        weeklyXp: stu.weeklyXp + xpReward,
        sparringWins: {
          ...(stu.sparringWins ?? {}),
          [botId]: (stu.sparringWins?.[botId] ?? 0) + 1,
        },
      }));
    },
    [updateActiveStudent]
  );

  const consumeAiCoachQuota = useCallback(() => {
    const current =
      stateRef.current.students.find(
        (s) => s.id === stateRef.current.activeStudentId
      ) ?? stateRef.current.students[0];
    if (current.aiCoachQuotaUsedToday >= current.aiCoachDailyLimit) {
      return false;
    }
    updateActiveStudent((stu) => ({
      ...stu,
      aiCoachQuotaUsedToday: stu.aiCoachQuotaUsedToday + 1,
    }));
    return true;
  }, [updateActiveStudent]);

  const createAssignment = useCallback(
    (input: Omit<Assignment, "id" | "createdAt">) => {
      const newAsg: Assignment = {
        ...input,
        id: `asg-${Date.now()}`,
        createdAt: todayWibIso(),
      };
      mutateState((prev) => ({
        ...prev,
        assignments: [newAsg, ...prev.assignments],
      }));
    },
    [mutateState]
  );

  const deleteAssignment = useCallback(
    (assignmentId: string) => {
      mutateState((prev) => ({
        ...prev,
        assignments: prev.assignments.filter((a) => a.id !== assignmentId),
      }));
    },
    [mutateState]
  );

  const createCustomLesson = useCallback(
    (input: Omit<Lesson, "id" | "source">) => {
      const newLesson: Lesson = {
        ...input,
        id: `lesson-custom-${Date.now()}`,
        source: "coach_custom",
      };
      mutateState((prev) => ({
        ...prev,
        lessons: [newLesson, ...prev.lessons],
      }));
    },
    [mutateState]
  );

  const deleteLesson = useCallback(
    (lessonId: string) => {
      const isSeed = curriculumSeed?.lessonIds.has(lessonId) ?? false;
      mutateState((prev) => ({
        ...prev,
        lessons: prev.lessons.filter((l) => l.id !== lessonId),
        archivedLessonIds: isSeed
          ? Array.from(new Set([...prev.archivedLessonIds, lessonId]))
          : prev.archivedLessonIds,
      }));
    },
    [mutateState]
  );

  const createCustomPuzzle = useCallback(
    (
      input: Omit<TacticalPuzzle, "id" | "source"> & {
        source?: TacticalPuzzle["source"];
      }
    ) => {
      const newPuzzle: TacticalPuzzle = {
        ...input,
        id: `pzl-custom-${Date.now()}`,
        source: input.source ?? "ssci_custom",
      };
      mutateState((prev) => ({
        ...prev,
        puzzles: [newPuzzle, ...prev.puzzles],
      }));
    },
    [mutateState]
  );

  const updatePuzzle = useCallback(
    (puzzleId: string, patch: Partial<Omit<TacticalPuzzle, "id">>) => {
      mutateState((prev) => ({
        ...prev,
        puzzles: prev.puzzles.map((p) =>
          p.id === puzzleId ? { ...p, ...patch, editedByAdmin: true } : p
        ),
      }));
    },
    [mutateState]
  );

  const deletePuzzle = useCallback(
    (puzzleId: string) => {
      const isSeed = curriculumSeed?.puzzleIds.has(puzzleId) ?? false;
      mutateState((prev) => ({
        ...prev,
        puzzles: prev.puzzles.filter((p) => p.id !== puzzleId),
        archivedPuzzleIds: isSeed
          ? Array.from(new Set([...prev.archivedPuzzleIds, puzzleId]))
          : prev.archivedPuzzleIds,
      }));
    },
    [mutateState]
  );

  const addStudent = useCallback(
    (
      name: string,
      username: string,
      age: number,
      classId: string,
      customId?: string
    ) => {
      mutateState((prev) => {
        if (
          prev.students.some(
            (s) => s.username.toLowerCase() === username.toLowerCase()
          )
        ) {
          return prev;
        }
        const today = todayWibIso();
        const newStu: StudentRecord = {
          id: customId ?? `stu-${Date.now()}`,
          username: username.toLowerCase(),
          name,
          age,
          classId,
          xp: 0,
          weeklyXp: 0,
          streak: 1,
          longestStreak: 1,
          streakFreezeLeft: 1,
          puzzleRating: 600,
          lastActive: "Baru bergabung",
          lastActiveDate: today,
          completedLessons: {},
          solvedPuzzleIds: [],
          puzzleStars: {},
          completedDrillIds: [],
          sparringWins: {},
          placementDone: false,
          themeStats: createEmptyThemeStats(),
          assignmentProgress: {},
          earnedBadgeIds: [],
          aiCoachQuotaUsedToday: 0,
          aiCoachDailyLimit: prev.globalAiDailyLimit,
        };
        return {
          ...prev,
          students: [...prev.students, newStu],
        };
      });
    },
    [mutateState]
  );

  const deleteStudentByUsername = useCallback(
    (username: string) => {
      mutateState((prev) => ({
        ...prev,
        students: prev.students.filter(
          (s) => s.username.toLowerCase() !== username.toLowerCase()
        ),
      }));
    },
    [mutateState]
  );

  const moveStudentClass = useCallback(
    (studentId: string, classId: string) => {
      mutateState((prev) => ({
        ...prev,
        students: prev.students.map((s) =>
          s.id === studentId ? { ...s, classId } : s
        ),
      }));
    },
    [mutateState]
  );

  const createClassRoom = useCallback(
    (input: Omit<ClassRoom, "id">) => {
      const newCls: ClassRoom = {
        ...input,
        id: `cls-${Date.now()}`,
      };
      mutateState((prev) => ({
        ...prev,
        classes: [...prev.classes, newCls],
      }));
    },
    [mutateState]
  );

  const updateClassRoom = useCallback(
    (id: string, patch: Partial<Omit<ClassRoom, "id">>) => {
      mutateState((prev) => ({
        ...prev,
        classes: prev.classes.map((c) => (c.id === id ? { ...c, ...patch } : c)),
      }));
    },
    [mutateState]
  );

  const deleteClassRoom = useCallback(
    (id: string) => {
      mutateState((prev) => {
        if (prev.classes.length <= 1) return prev;
        const fallback = prev.classes.find((c) => c.id !== id) ?? prev.classes[0];
        return {
          ...prev,
          classes: prev.classes.filter((c) => c.id !== id),
          students: prev.students.map((s) =>
            s.classId === id ? { ...s, classId: fallback.id } : s
          ),
        };
      });
    },
    [mutateState]
  );

  const createCoach = useCallback(
    (input: Omit<CoachProfile, "id">) => {
      const cleanName = input.name.trim();
      if (!cleanName) return;
      const newCoach: CoachProfile = {
        id: `coach-${Date.now()}`,
        name: cleanName,
        title: input.title?.trim() || undefined,
        specialty: input.specialty?.trim() || undefined,
        phone: input.phone?.trim() || undefined,
      };
      mutateState((prev) => ({
        ...prev,
        coaches: [...prev.coaches, newCoach],
      }));
    },
    [mutateState]
  );

  const updateCoach = useCallback(
    (id: string, patch: Partial<Omit<CoachProfile, "id">>) => {
      mutateState((prev) => {
        const existing = prev.coaches.find((c) => c.id === id);
        if (!existing) return prev;
        const nextName =
          patch.name !== undefined ? patch.name.trim() || existing.name : existing.name;
        const updatedCoach: CoachProfile = {
          ...existing,
          ...patch,
          name: nextName,
          title:
            patch.title !== undefined
              ? patch.title.trim() || undefined
              : existing.title,
          specialty:
            patch.specialty !== undefined
              ? patch.specialty.trim() || undefined
              : existing.specialty,
          phone:
            patch.phone !== undefined
              ? patch.phone.trim() || undefined
              : existing.phone,
        };
        const renamed = nextName !== existing.name;
        return {
          ...prev,
          coaches: prev.coaches.map((c) => (c.id === id ? updatedCoach : c)),
          classes: renamed
            ? prev.classes.map((cls) =>
                cls.coachName === existing.name
                  ? { ...cls, coachName: nextName }
                  : cls
              )
            : prev.classes,
        };
      });
    },
    [mutateState]
  );

  const deleteCoach = useCallback(
    (id: string) => {
      mutateState((prev) => {
        if (prev.coaches.length <= 1) return prev;
        const target = prev.coaches.find((c) => c.id === id);
        if (!target) return prev;
        const remaining = prev.coaches.filter((c) => c.id !== id);
        const fallbackName = remaining[0]?.name ?? "Admin SSCI";
        return {
          ...prev,
          coaches: remaining,
          classes: prev.classes.map((cls) =>
            cls.coachName === target.name
              ? { ...cls, coachName: fallbackName }
              : cls
          ),
        };
      });
    },
    [mutateState]
  );

  const setGlobalAiQuota = useCallback(
    (limit: number) => {
      const clamped = Math.max(1, Math.min(50, Math.round(limit)));
      mutateState((prev) => ({
        ...prev,
        globalAiDailyLimit: clamped,
        students: prev.students.map((s) => ({
          ...s,
          aiCoachDailyLimit: clamped,
        })),
      }));
    },
    [mutateState]
  );

  const resetWeeklyLeaderboard = useCallback(() => {
    mutateState((prev) => ({
      ...prev,
      students: prev.students.map((s) => ({
        ...s,
        weeklyXp: 0,
        streakFreezeLeft: 1,
      })),
    }));
  }, [mutateState]);

  const restoreSchoolBackup = useCallback(
    (payload: Partial<PersistedState>) => {
      if (!payload || typeof payload !== "object") {
        return { ok: false, message: "Format file backup JSON tidak valid." };
      }
      const archivedLessons = Array.isArray(payload.archivedLessonIds)
        ? payload.archivedLessonIds
        : [];
      const archivedPuzzles = Array.isArray(payload.archivedPuzzleIds)
        ? payload.archivedPuzzleIds
        : [];
      mutateState((prev) => ({
        ...prev,
        classes:
          Array.isArray(payload.classes) && payload.classes.length > 0
            ? payload.classes
            : prev.classes,
        coaches:
          Array.isArray(payload.coaches) && payload.coaches.length > 0
            ? payload.coaches
            : prev.coaches,
        students:
          Array.isArray(payload.students) && payload.students.length > 0
            ? payload.students
            : prev.students,
        assignments: Array.isArray(payload.assignments)
          ? payload.assignments
          : prev.assignments,
        archivedLessonIds: archivedLessons,
        archivedPuzzleIds: archivedPuzzles,
        lessons: Array.isArray(payload.lessons)
          ? mergeLessonsWithSeeds(payload.lessons, archivedLessons, curriculumSeed?.lessons ?? [])
          : prev.lessons,
        puzzles: Array.isArray(payload.puzzles)
          ? mergePuzzlesWithSeeds(payload.puzzles, archivedPuzzles, curriculumSeed?.puzzles ?? [])
          : prev.puzzles,
        globalAiDailyLimit:
          typeof payload.globalAiDailyLimit === "number"
            ? Math.max(1, Math.min(50, payload.globalAiDailyLimit))
            : prev.globalAiDailyLimit,
      }));
      return {
        ok: true,
        message: "Backup sekolah berhasil dipulihkan dan disinkronkan ke server!",
      };
    },
    [mutateState]
  );

  const resetDemoData = useCallback(() => {
    window.localStorage.removeItem(STORAGE_KEY);
    revision.current += 1;
    setState((prev) => ({
      ...createBaseState(curriculumSeed, null),
      role: prev.role,
      students: prev.students,
      activeStudentId: prev.activeStudentId,
    }));
  }, []);

  const activeStudent = useMemo(
    () =>
      state.students.find((s) => s.id === state.activeStudentId) ??
      state.students[0] ??
      EMPTY_STUDENT,
    [state.activeStudentId, state.students]
  );

  const activeClass = useMemo(
    () =>
      state.classes.find((c) => c.id === activeStudent.classId) ??
      state.classes[0] ?? { id: "", name: "Belum ada kelas", schedule: "—", level: "", coachName: "—" },
    [state.classes, activeStudent.classId]
  );

  const value = useMemo<WorkspaceContextValue>(
    () => ({
      ...state,
      activeStudent,
      activeClass,
      workspaceReady: hydrated && curriculumReady,
      workspaceLoadFailed: workspaceLoadFailed || curriculumLoadFailed,
      retryWorkspaceLoad,
      setRole,
      setActiveStudentId,
      syncAiQuotaFromServer,
      completeLesson,
      recordPuzzleAttempt,
      recordPuzzleRushScore,
      completePlacementQuiz,
      recordRetryBlunderSolved,
      recordSrsReviewCompleted,
      recordVisionSession,
      auditAllPuzzles,
      completeDrill,
      recordSparringWin,
      consumeAiCoachQuota,
      createAssignment,
      deleteAssignment,
      createCustomLesson,
      deleteLesson,
      createCustomPuzzle,
      updatePuzzle,
      deletePuzzle,
      addStudent,
      deleteStudentByUsername,
      moveStudentClass,
      createClassRoom,
      updateClassRoom,
      deleteClassRoom,
      createCoach,
      updateCoach,
      deleteCoach,
      setGlobalAiQuota,
      resetWeeklyLeaderboard,
      addAuditLog,
      restoreSchoolBackup,
      resetDemoData,
    }),
    [
      state,
      activeStudent,
      activeClass,
      hydrated,
      curriculumReady,
      workspaceLoadFailed,
      curriculumLoadFailed,
      retryWorkspaceLoad,
      setRole,
      setActiveStudentId,
      syncAiQuotaFromServer,
      completeLesson,
      recordPuzzleAttempt,
      recordPuzzleRushScore,
      completePlacementQuiz,
      recordRetryBlunderSolved,
      recordSrsReviewCompleted,
      recordVisionSession,
      auditAllPuzzles,
      completeDrill,
      recordSparringWin,
      consumeAiCoachQuota,
      createAssignment,
      deleteAssignment,
      createCustomLesson,
      deleteLesson,
      createCustomPuzzle,
      updatePuzzle,
      deletePuzzle,
      addStudent,
      deleteStudentByUsername,
      moveStudentClass,
      createClassRoom,
      updateClassRoom,
      deleteClassRoom,
      createCoach,
      updateCoach,
      deleteCoach,
      setGlobalAiQuota,
      resetWeeklyLeaderboard,
      addAuditLog,
      restoreSchoolBackup,
      resetDemoData,
    ]
  );

  const storageModeValue = useMemo<SsciStorageModeContextValue>(
    () => ({ storageMode }),
    [storageMode]
  );
  const puzzleAuditValue = useMemo<SsciPuzzleAuditContextValue>(
    () => ({ puzzleAudit, cancelPuzzleAudit }),
    [puzzleAudit, cancelPuzzleAudit]
  );

  return (
    <SsciContext.Provider value={value}>
      <SsciStorageModeContext.Provider value={storageModeValue}>
        <SsciPuzzleAuditContext.Provider value={puzzleAuditValue}>
          {children}
        </SsciPuzzleAuditContext.Provider>
      </SsciStorageModeContext.Provider>
    </SsciContext.Provider>
  );
}

export function SsciProvider({
  children,
  initialSession = null,
  initialWorkspace = null,
}: {
  children: React.ReactNode;
  initialSession?: InitialSessionHint | null;
  initialWorkspace?: WorkspaceSnapshotPayload | null;
}) {
  return (
    <LocalPrefsProvider>
      <SyncStatusProvider>
        <WorkspaceProvider
          initialSession={initialSession}
          initialWorkspace={initialWorkspace}
        >
          {children}
        </WorkspaceProvider>
      </SyncStatusProvider>
    </LocalPrefsProvider>
  );
}

// ============================ HOOKS ============================

/** Workspace state and actions. Re-renders only when workspace data changes. */
export function useSsciWorkspace(): WorkspaceContextValue {
  const ctx = useContext(SsciContext);
  if (!ctx) throw new Error("useSsci must be used inside SsciProvider");
  return ctx;
}

export function useSsciPrefs(): SsciPrefsContextValue {
  const ctx = useContext(SsciPrefsContext);
  if (!ctx) throw new Error("useSsciPrefs must be used inside SsciProvider");
  return ctx;
}

/** Save indicator and manual retry; the only consumers re-rendered by a save-status change. */
export function useSsciSyncStatus(): SsciSyncContextValue {
  const ctx = useContext(SsciSyncContext);
  if (!ctx) throw new Error("useSsciSyncStatus must be used inside SsciProvider");
  return ctx;
}

export function useSsciStorageMode(): SsciStorageModeContextValue {
  const ctx = useContext(SsciStorageModeContext);
  if (!ctx) throw new Error("useSsciStorageMode must be used inside SsciProvider");
  return ctx;
}

/** Progress of "Audit Semua Puzzle" (`null` when no audit is running). */
export function useSsciPuzzleAudit(): SsciPuzzleAuditContextValue {
  const ctx = useContext(SsciPuzzleAuditContext);
  if (!ctx) throw new Error("useSsciPuzzleAudit must be used inside SsciProvider");
  return ctx;
}

/**
 * Workspace data + local preferences + storage mode. It no longer tracks the save status:
 * read that from `useSsciSyncStatus()` so saves do not re-render the component.
 */
export function useSsci(): SsciContextValue {
  const workspace = useSsciWorkspace();
  const prefs = useSsciPrefs();
  const storageMode = useSsciStorageMode();
  return useMemo(
    () => ({ ...workspace, ...prefs, ...storageMode }),
    [workspace, prefs, storageMode]
  );
}
