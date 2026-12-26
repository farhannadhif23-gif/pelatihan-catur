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
import {
  INITIAL_ASSIGNMENTS,
  INITIAL_CLASSES,
  INITIAL_COACHES,
  SEED_DRILLS,
  SEED_LESSONS,
  SEED_PUZZLES,
} from "@/data/curriculum";
import type { AuthRole } from "@/lib/auth";
import type { WorkspaceSnapshotPayload } from "@/lib/workspace-snapshot";
import {
  validatePuzzleFide,
  verifyPuzzleTacticsSync,
} from "@/lib/puzzle-validator";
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
  type PracticeDrill,
  type PuzzleTheme,
  type StudentRecord,
  type TacticalPuzzle,
  type UserRole,
  type VisionMode,
} from "@/types/ssci";

const STORAGE_KEY = "ssci_learn_state_v5";
const PREFS_KEY = "ssci_learn_user_prefs_v4";

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actor: string;
  action: string;
  detail: string;
}

interface UserLocalPrefs {
  soundMuted: boolean;
  ttsEnabled: boolean;
  boardTheme: BoardTheme;
}

interface PersistedState {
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

export interface InitialSessionHint {
  id: string;
  role: AuthRole;
  studentId?: string;
}

interface SsciContextValue extends PersistedState {
  activeStudent: StudentRecord;
  activeClass: ClassRoom;
  workspaceReady: boolean;
  workspaceLoadFailed: boolean;
  retryWorkspaceLoad: () => void;
  syncStatus: "idle" | "saving" | "saved" | "error";
  retryWorkspaceSync: () => void;
  storageMode: "postgresql" | "local-server-json";
  soundMuted: boolean;
  ttsEnabled: boolean;
  boardTheme: BoardTheme;
  setRole: (role: UserRole) => void;
  setActiveStudentId: (id: string) => void;
  toggleSoundMuted: () => void;
  toggleTtsEnabled: () => void;
  setBoardTheme: (theme: BoardTheme) => void;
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
  auditAllPuzzles: () => { total: number; passed: number; flagged: number };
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

const DEFAULT_PREFS: UserLocalPrefs = {
  soundMuted: false,
  ttsEnabled: true,
  boardTheme: "wood",
};

const DEFAULT_STATE: PersistedState = {
  role: "student",
  activeStudentId: "",
  globalAiDailyLimit: 8,
  lessons: SEED_LESSONS,
  puzzles: SEED_PUZZLES,
  archivedLessonIds: [],
  archivedPuzzleIds: [],
  drills: SEED_DRILLS,
  classes: INITIAL_CLASSES,
  coaches: INITIAL_COACHES,
  assignments: INITIAL_ASSIGNMENTS,
  students: [],
  auditLogs: [
    {
      id: "log-init-1",
      timestamp: "2026-12-07 09:00",
      actor: "Admin SSCI",
      action: "Inisialisasi Portal",
      detail: `Kurikulum aktif (${SEED_LESSONS.length} Materi, ${SEED_PUZZLES.length} Puzzle terverifikasi, ${SEED_DRILLS.length} Drill).`,
    },
  ],
};

const EMPTY_STUDENT: StudentRecord = {
  id: "", username: "", name: "Siswa SSCI", age: 0, classId: "",
  xp: 0, weeklyXp: 0, streak: 0, streakFreezeLeft: 0, puzzleRating: 600,
  lastActive: "", completedLessons: {}, solvedPuzzleIds: [], completedDrillIds: [],
  themeStats: createEmptyThemeStats(), assignmentProgress: {}, earnedBadgeIds: [],
  aiCoachQuotaUsedToday: 0, aiCoachDailyLimit: 8,
};

function diffStudents(before: StudentRecord[], after: StudentRecord[]) {
  const previous = new Map(before.map((student) => [student.id, student]));
  const currentIds = new Set(after.map((student) => student.id));
  const upserts = after.flatMap((student) => {
    const old = previous.get(student.id);
    if (!old) return [student];
    const entries = Object.entries(student).filter(([key, value]) =>
      key !== "id" && JSON.stringify(value) !== JSON.stringify(old[key as keyof StudentRecord])
    );
    return entries.length ? [{ id: student.id, ...Object.fromEntries(entries) }] : [];
  });
  return { upserts, deletedIds: before.filter((student) => !currentIds.has(student.id)).map((student) => student.id) };
}

const SsciContext = createContext<SsciContextValue | null>(null);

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

function normalizeLegacyLessonTrack(lesson: Lesson): Lesson {
  const rawTrack = lesson.track as string;
  if (rawTrack === "Endgame & Strategi") {
    return { ...lesson, track: "Taktik Dasar" };
  }
  return lesson;
}

function mergeLessonsWithSeeds(
  savedLessons: Lesson[] | undefined,
  archivedIds: string[]
): Lesson[] {
  const archived = new Set(archivedIds);
  const custom = (savedLessons ?? [])
    .filter((l) => l.source === "coach_custom")
    .map(normalizeLegacyLessonTrack);
  const seeds = SEED_LESSONS.filter((s) => !archived.has(s.id));
  return [...custom, ...seeds];
}

const SEED_PUZZLE_ID_SET = new Set(SEED_PUZZLES.map((p) => p.id));

function applyWorkspaceSnapshot(
  prev: PersistedState,
  data: {
    storageMode?: "postgresql" | "local-server-json";
    workspace?: Partial<PersistedState> | Record<string, unknown> | null;
    aiQuota?: { used: number; limit: number };
  },
  initialSession: InitialSessionHint
): { nextState: PersistedState; syncedStudents: StudentRecord[] | null } {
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
        lessons: mergeLessonsWithSeeds(ws.lessons, archivedLessons),
        puzzles: mergePuzzlesWithSeeds(ws.puzzles, archivedPuzzles),
        drills: SEED_DRILLS,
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

  return { syncedStudents: null, nextState: prev };
}

function mergePuzzlesWithSeeds(
  savedPuzzles: TacticalPuzzle[] | undefined,
  archivedIds: string[]
): TacticalPuzzle[] {
  const archived = new Set(archivedIds);
  const savedMap = new Map<string, TacticalPuzzle>();
  for (const p of savedPuzzles ?? []) {
    if (p?.id) savedMap.set(p.id, p);
  }
  // Preserve ALL non-seed puzzles regardless of source (ssci_custom, lichess_cc0, chesscom)
  const customOrImported = (savedPuzzles ?? []).filter(
    (p) => p?.id && !SEED_PUZZLE_ID_SET.has(p.id) && !archived.has(p.id)
  );
  // Keep seed puzzles fresh from source code unless explicitly edited by Admin
  const seeds = SEED_PUZZLES.filter((s) => !archived.has(s.id)).map((seed) => {
    const saved = savedMap.get(seed.id);
    return saved?.editedByAdmin ? saved : seed;
  });
  return [...customOrImported, ...seeds];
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

export function SsciProvider({
  children,
  initialSession = null,
  initialWorkspace = null,
}: {
  children: React.ReactNode;
  initialSession?: InitialSessionHint | null;
  initialWorkspace?: WorkspaceSnapshotPayload | null;
}) {
  const initialApplied = useMemo(() => {
    const base: PersistedState = {
      ...DEFAULT_STATE,
      role: initialSession?.role ?? "student",
      activeStudentId: initialSession?.studentId ?? DEFAULT_STATE.activeStudentId,
    };
    if (initialWorkspace && initialSession) {
      return applyWorkspaceSnapshot(base, initialWorkspace, initialSession);
    }
    return { nextState: base, syncedStudents: null };
  }, [initialSession, initialWorkspace]);

  const [state, setState] = useState<PersistedState>(initialApplied.nextState);
  const [prefs, setPrefs] = useState<UserLocalPrefs>(DEFAULT_PREFS);
  const [hydrated, setHydrated] = useState(
    () => Boolean(initialWorkspace && initialSession)
  );
  const [storageMode, setStorageMode] = useState<
    "postgresql" | "local-server-json"
  >(() => initialWorkspace?.storageMode ?? "local-server-json");

  const [workspaceLoadFailed, setWorkspaceLoadFailed] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [syncAttempt, setSyncAttempt] = useState(0);
  const [syncStatus, setSyncStatus] = useState<SsciContextValue["syncStatus"]>("idle");
  const retryWorkspaceLoad = useCallback(
    () => setLoadAttempt((value) => value + 1),
    []
  );
  const retryWorkspaceSync = useCallback(
    () => setSyncAttempt((value) => value + 1),
    []
  );
  const revision = useRef(0);
  const savedRevision = useRef(0);
  const saveQueue = useRef<Promise<void>>(Promise.resolve());
  const lastSavedStudents = useRef<StudentRecord[]>(
    initialApplied.syncedStudents ?? []
  );
  const stateRef = useRef(state);
  stateRef.current = state;

  // 1. Load per-user audio/theme prefs (strictly local per browser, never shared globally!)
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(PREFS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<UserLocalPrefs>;
        setPrefs({
          soundMuted: Boolean(parsed.soundMuted),
          ttsEnabled: parsed.ttsEnabled !== false,
          boardTheme:
            parsed.boardTheme === "green" || parsed.boardTheme === "blue"
              ? parsed.boardTheme
              : "wood",
        });
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    } catch {
      // ignore
    }
  }, [prefs]);

  // 2. Hydrate workspace ONLY from server when authenticated (skip redundant fetch when SSR snapshot exists!)
  useEffect(() => {
    let cancelled = false;
    setWorkspaceLoadFailed(false);
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved) {
        if (!initialSession) {
          window.localStorage.removeItem(STORAGE_KEY);
        } else {
          const parsed = JSON.parse(saved) as Partial<PersistedState> & {
            sessionOwnerId?: string;
          };
          const sameOwner = parsed.sessionOwnerId === initialSession.id;
          const studentRoleSpoof =
            initialSession.role === "student" && parsed.role !== "student";
          if (!sameOwner || studentRoleSpoof) {
            window.localStorage.removeItem(STORAGE_KEY);
          } else if (!initialWorkspace) {
            const archivedLessons = Array.isArray(parsed.archivedLessonIds)
              ? parsed.archivedLessonIds
              : [];
            const archivedPuzzles = Array.isArray(parsed.archivedPuzzleIds)
              ? parsed.archivedPuzzleIds
              : [];
            setState((prev) => ({
              ...prev,
              ...parsed,
              archivedLessonIds: archivedLessons,
              archivedPuzzleIds: archivedPuzzles,
              lessons: mergeLessonsWithSeeds(parsed.lessons, archivedLessons),
              puzzles: mergePuzzlesWithSeeds(parsed.puzzles, archivedPuzzles),
              drills: SEED_DRILLS,
              students: initialSession.role === "admin"
                ? parsed.students ?? prev.students
                : (parsed.students ?? []).filter(({ id }) => id === (initialSession.studentId ?? initialSession.id)),
              classes: parsed.classes?.length ? parsed.classes : prev.classes,
              coaches: parsed.coaches?.length ? parsed.coaches : prev.coaches,
              assignments: parsed.assignments ?? prev.assignments,
              auditLogs:
                initialSession.role === "admin" && parsed.auditLogs?.length
                  ? parsed.auditLogs
                  : [],
            }));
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
      .then(
        (
          data: {
            storageMode?: "postgresql" | "local-server-json";
            workspace?: Partial<PersistedState> | null;
            aiQuota?: { used: number; limit: number };
          } | null
        ) => {
          if (cancelled || !data) return;
          if (data.storageMode) setStorageMode(data.storageMode);
          setState((prev) => {
            const applied = applyWorkspaceSnapshot(prev, data, initialSession);
            if (applied.syncedStudents) {
              lastSavedStudents.current = applied.syncedStudents;
            }
            return applied.nextState;
          });
        }
      )
      .then(() => { if (!cancelled) setHydrated(true); })
      .catch(() => { if (!cancelled) setWorkspaceLoadFailed(true); });

    return () => {
      cancelled = true;
    };
  }, [initialSession, initialWorkspace, loadAttempt]);

  useEffect(() => {
    if (!hydrated || !initialSession || revision.current === savedRevision.current) return;
    const currentRevision = revision.current;
    const timer = setTimeout(() => {
      saveQueue.current = saveQueue.current.then(async () => {
        if (currentRevision !== revision.current || savedRevision.current === currentRevision) return;
        const workspace = {
          lessons: state.lessons.filter((lesson) => lesson.source === "coach_custom"),
          puzzles: state.puzzles.filter((puzzle) => !SEED_PUZZLE_ID_SET.has(puzzle.id) || puzzle.editedByAdmin),
          archivedLessonIds: state.archivedLessonIds,
          archivedPuzzleIds: state.archivedPuzzleIds,
          assignments: state.assignments,
          classes: state.classes,
          coaches: state.coaches,
          globalAiDailyLimit: state.globalAiDailyLimit,
          auditLogs: state.auditLogs,
        };
        const selfId = initialSession.studentId ?? initialSession.id;
        const selfRecord = state.students.find((student) => student.id === selfId);
        const staff = initialSession.role === "admin";
        if (!staff && !selfRecord) return;

        setSyncStatus("saving");
        try {
          const res = await fetch("/api/state/sync", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(staff
              ? { scope: "staff_workspace", workspace: {
                  ...workspace, studentChanges: diffStudents(lastSavedStudents.current, state.students),
                } }
              : { scope: "student_self", studentSelf: selfRecord }),
          });
          if (!res.ok) throw new Error("Workspace save failed");
          savedRevision.current = currentRevision;
          if (staff) lastSavedStudents.current = state.students;
          if (currentRevision !== revision.current) return;

          try {
            window.localStorage.setItem(STORAGE_KEY, JSON.stringify({
              ...workspace,
              sessionOwnerId: initialSession.id,
              role: initialSession.role,
              activeStudentId: state.activeStudentId,
              students: staff ? state.students : [selfRecord],
              auditLogs: staff ? state.auditLogs : [],
            }));
          } catch {
            // Server persistence succeeded even if local storage is unavailable.
          }
          setSyncStatus("saved");
        } catch {
          if (currentRevision === revision.current) setSyncStatus("error");
        }
      });
    }, 350);
    return () => clearTimeout(timer);
  }, [state, hydrated, initialSession, syncAttempt]);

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

  const toggleSoundMuted = useCallback(() => {
    setPrefs((p) => ({ ...p, soundMuted: !p.soundMuted }));
  }, []);

  const toggleTtsEnabled = useCallback(() => {
    setPrefs((p) => ({ ...p, ttsEnabled: !p.ttsEnabled }));
  }, []);

  const setBoardTheme = useCallback((boardTheme: BoardTheme) => {
    setPrefs((p) => ({ ...p, boardTheme }));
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

  /** Synchronous computation BEFORE setState so caller receives TRUE counts (fixes 0/0 bug!) */
  const auditAllPuzzles = useCallback(() => {
    const currentPuzzles = stateRef.current.puzzles;
    let passed = 0;
    let flagged = 0;
    const audited = currentPuzzles.map((p) => {
      const fide = validatePuzzleFide(p.fen, p.moves);
      const tac = fide.valid ? verifyPuzzleTacticsSync(p.fen, p.moves) : null;
      const ok = fide.valid && tac !== null && tac.status !== "fail";
      if (ok) {
        passed++;
        return {
          ...p,
          status: p.status === "draft" ? ("draft" as const) : ("published" as const),
          isEngineVerified: true,
          engineEvalCp: tac?.evalAfterCp,
        };
      }
      flagged++;
      return {
        ...p,
        status: "needs_review" as const,
        isEngineVerified: false,
      };
    });
    mutateState((prev) => ({ ...prev, puzzles: audited }));
    return { total: currentPuzzles.length, passed, flagged };
  }, [mutateState]);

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
      const isSeed = SEED_LESSONS.some((s) => s.id === lessonId);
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
      const isSeed = SEED_PUZZLE_ID_SET.has(puzzleId);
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
          ? mergeLessonsWithSeeds(payload.lessons, archivedLessons)
          : prev.lessons,
        puzzles: Array.isArray(payload.puzzles)
          ? mergePuzzlesWithSeeds(payload.puzzles, archivedPuzzles)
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
    setState((prev) => ({ ...DEFAULT_STATE, role: prev.role, students: prev.students, activeStudentId: prev.activeStudentId }));
  }, []);

  const activeStudent = useMemo(
    () =>
      state.students.find((s) => s.id === state.activeStudentId) ??
      state.students[0] ?? EMPTY_STUDENT,
    [state.activeStudentId, state.students]
  );

  const activeClass = useMemo(
    () =>
      state.classes.find((c) => c.id === activeStudent.classId) ??
      state.classes[0] ?? { id: "", name: "Belum ada kelas", schedule: "—", level: "", coachName: "—" },
    [state.classes, activeStudent.classId]
  );

  const value = useMemo<SsciContextValue>(
    () => ({
      ...state,
      activeStudent,
      activeClass,
      workspaceReady: hydrated,
      workspaceLoadFailed,
      retryWorkspaceLoad,
      syncStatus,
      retryWorkspaceSync,
      storageMode,
      soundMuted: prefs.soundMuted,
      ttsEnabled: prefs.ttsEnabled,
      boardTheme: prefs.boardTheme,
      setRole,
      setActiveStudentId,
      toggleSoundMuted,
      toggleTtsEnabled,
      setBoardTheme,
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
      workspaceLoadFailed,
      retryWorkspaceLoad,
      syncStatus,
      retryWorkspaceSync,
      storageMode,
      prefs.soundMuted,
      prefs.ttsEnabled,
      prefs.boardTheme,
      setRole,
      setActiveStudentId,
      toggleSoundMuted,
      toggleTtsEnabled,
      setBoardTheme,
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

  return <SsciContext.Provider value={value}>{children}</SsciContext.Provider>;
}

export function useSsci() {
  const ctx = useContext(SsciContext);
  if (!ctx) throw new Error("useSsci must be used inside SsciProvider");
  return ctx;
}
