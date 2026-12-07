"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  INITIAL_ASSIGNMENTS,
  INITIAL_CLASSES,
  INITIAL_STUDENTS,
  SEED_DRILLS,
  SEED_LESSONS,
  SEED_PUZZLES,
} from "@/data/curriculum";
import type {
  Assignment,
  ClassRoom,
  Lesson,
  PracticeDrill,
  PuzzleTheme,
  StudentRecord,
  TacticalPuzzle,
  UserRole,
} from "@/types/ssci";

const STORAGE_KEY = "ssci_learn_mvp_state_v2";

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actor: string;
  action: string;
  detail: string;
}

interface PersistedState {
  role: UserRole;
  activeStudentId: string;
  soundMuted: boolean;
  globalAiDailyLimit: number;
  lessons: Lesson[];
  puzzles: TacticalPuzzle[];
  drills: PracticeDrill[];
  classes: ClassRoom[];
  assignments: Assignment[];
  students: StudentRecord[];
  auditLogs: AuditLogEntry[];
}

interface SsciContextValue extends PersistedState {
  activeStudent: StudentRecord;
  activeClass: ClassRoom;
  setRole: (role: UserRole) => void;
  setActiveStudentId: (id: string) => void;
  toggleSoundMuted: () => void;
  completeLesson: (lessonId: string, stars: number, xpReward: number) => void;
  recordPuzzleAttempt: (
    puzzle: TacticalPuzzle,
    solvedCleanly: boolean
  ) => void;
  completeDrill: (drillId: string, xpReward: number) => void;
  consumeAiCoachQuota: () => boolean;
  createAssignment: (input: Omit<Assignment, "id" | "createdAt">) => void;
  deleteAssignment: (assignmentId: string) => void;
  createCustomLesson: (input: Omit<Lesson, "id" | "source">) => void;
  deleteLesson: (lessonId: string) => void;
  createCustomPuzzle: (input: Omit<TacticalPuzzle, "id" | "source">) => void;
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
  setGlobalAiQuota: (limit: number) => void;
  resetWeeklyLeaderboard: () => void;
  addAuditLog: (actor: string, action: string, detail: string) => void;
  resetDemoData: () => void;
}

const DEFAULT_STATE: PersistedState = {
  role: "student",
  activeStudentId: INITIAL_STUDENTS[0].id,
  soundMuted: false,
  globalAiDailyLimit: 8,
  lessons: SEED_LESSONS,
  puzzles: SEED_PUZZLES,
  drills: SEED_DRILLS,
  classes: INITIAL_CLASSES,
  assignments: INITIAL_ASSIGNMENTS,
  students: INITIAL_STUDENTS,
  auditLogs: [
    {
      id: "log-init-1",
      timestamp: "2026-12-06 09:00",
      actor: "Admin SSCI",
      action: "Inisialisasi Portal",
      detail: "Kurikulum awal (3 Level, 5 Lesson, 12 Puzzle, 5 Drill) aktif.",
    },
  ],
};

const SsciContext = createContext<SsciContextValue | null>(null);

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
  if (stu.completedDrillIds.length >= 1) {
    badges.add("badge-bot-slayer");
  }

  let bonusXp = 0;
  const nextAsgProgress = { ...stu.assignmentProgress };
  for (const asg of assignments) {
    if (asg.classId !== stu.classId) continue;
    const prev = nextAsgProgress[asg.id] ?? {
      lessonDone: false,
      puzzlesDone: 0,
      drillDone: false,
      completed: false,
    };
    const lessonDone = !asg.lessonId || Boolean(stu.completedLessons[asg.lessonId]);
    const drillDone = !asg.drillId || stu.completedDrillIds.includes(asg.drillId);
    const puzzlesOk = prev.puzzlesDone >= asg.puzzleTargetCount;
    const isNowComplete = lessonDone && drillDone && puzzlesOk;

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

export function SsciProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<PersistedState>(DEFAULT_STATE);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<PersistedState>;
        setState((prev) => ({
          ...prev,
          ...parsed,
          lessons: parsed.lessons?.length ? parsed.lessons : prev.lessons,
          puzzles: parsed.puzzles?.length ? parsed.puzzles : prev.puzzles,
          students: parsed.students?.length ? parsed.students : prev.students,
          classes: parsed.classes?.length ? parsed.classes : prev.classes,
          assignments: parsed.assignments ?? prev.assignments,
          auditLogs: parsed.auditLogs?.length ? parsed.auditLogs : prev.auditLogs,
        }));
      }
    } catch {
      // Ignore corrupt storage
    } finally {
      setHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors
    }
  }, [state, hydrated]);

  const updateActiveStudent = useCallback(
    (updater: (stu: StudentRecord, allAsg: Assignment[]) => StudentRecord) => {
      setState((prev) => ({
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
    []
  );

  const setRole = useCallback((role: UserRole) => {
    setState((prev) => ({ ...prev, role }));
  }, []);

  const setActiveStudentId = useCallback((activeStudentId: string) => {
    setState((prev) => ({ ...prev, activeStudentId }));
  }, []);

  const toggleSoundMuted = useCallback(() => {
    setState((prev) => ({ ...prev, soundMuted: !prev.soundMuted }));
  }, []);

  const addAuditLog = useCallback(
    (actor: string, action: string, detail: string) => {
      setState((prev) => ({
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
        ].slice(0, 50),
      }));
    },
    []
  );

  const completeLesson = useCallback(
    (lessonId: string, stars: number, xpReward: number) => {
      updateActiveStudent((stu) => {
        const existing = stu.completedLessons[lessonId];
        const earnedXp = existing ? Math.round(xpReward * 0.25) : xpReward;
        const bestStars = Math.max(existing?.stars ?? 0, stars);
        return {
          ...stu,
          xp: stu.xp + earnedXp,
          weeklyXp: stu.weeklyXp + earnedXp,
          lastActive: "Hari ini",
          completedLessons: {
            ...stu.completedLessons,
            [lessonId]: {
              stars: bestStars,
              completedAt: new Date().toISOString().slice(0, 10),
            },
          },
        };
      });
    },
    [updateActiveStudent]
  );

  const recordPuzzleAttempt = useCallback(
    (puzzle: TacticalPuzzle, solvedCleanly: boolean) => {
      updateActiveStudent((stu, assignments) => {
        const themeKey: PuzzleTheme = puzzle.theme;
        const prevTheme = stu.themeStats[themeKey] ?? { attempts: 0, solved: 0 };
        const alreadySolved = stu.solvedPuzzleIds.includes(puzzle.id);
        const ratingDelta = solvedCleanly ? 14 : -8;
        const xpGain = solvedCleanly ? (alreadySolved ? 5 : 15) : 2;

        const nextAsgProgress = { ...stu.assignmentProgress };
        if (solvedCleanly) {
          for (const asg of assignments) {
            if (asg.classId !== stu.classId) continue;
            if (!asg.puzzleTheme || asg.puzzleTheme === puzzle.theme) {
              const cur = nextAsgProgress[asg.id] ?? {
                lessonDone: false,
                puzzlesDone: 0,
                drillDone: false,
                completed: false,
              };
              nextAsgProgress[asg.id] = {
                ...cur,
                puzzlesDone: Math.min(asg.puzzleTargetCount, cur.puzzlesDone + 1),
              };
            }
          }
        }

        return {
          ...stu,
          xp: stu.xp + xpGain,
          weeklyXp: stu.weeklyXp + xpGain,
          puzzleRating: Math.max(400, stu.puzzleRating + ratingDelta),
          lastActive: "Hari ini",
          solvedPuzzleIds:
            solvedCleanly && !alreadySolved
              ? [...stu.solvedPuzzleIds, puzzle.id]
              : stu.solvedPuzzleIds,
          themeStats: {
            ...stu.themeStats,
            [themeKey]: {
              attempts: prevTheme.attempts + 1,
              solved: prevTheme.solved + (solvedCleanly ? 1 : 0),
            },
          },
          assignmentProgress: nextAsgProgress,
        };
      });
    },
    [updateActiveStudent]
  );

  const completeDrill = useCallback(
    (drillId: string, xpReward: number) => {
      updateActiveStudent((stu) => {
        const already = stu.completedDrillIds.includes(drillId);
        const gain = already ? Math.round(xpReward * 0.4) : xpReward;
        return {
          ...stu,
          xp: stu.xp + gain,
          weeklyXp: stu.weeklyXp + gain,
          lastActive: "Hari ini",
          completedDrillIds: already
            ? stu.completedDrillIds
            : [...stu.completedDrillIds, drillId],
        };
      });
    },
    [updateActiveStudent]
  );

  const consumeAiCoachQuota = useCallback(() => {
    const current =
      state.students.find((s) => s.id === state.activeStudentId) ??
      state.students[0];
    if (current.aiCoachQuotaUsedToday >= current.aiCoachDailyLimit) {
      return false;
    }
    updateActiveStudent((stu) => ({
      ...stu,
      aiCoachQuotaUsedToday: stu.aiCoachQuotaUsedToday + 1,
    }));
    return true;
  }, [state.activeStudentId, state.students, updateActiveStudent]);

  const createAssignment = useCallback(
    (input: Omit<Assignment, "id" | "createdAt">) => {
      const newAsg: Assignment = {
        ...input,
        id: `asg-${Date.now()}`,
        createdAt: new Date().toISOString().slice(0, 10),
      };
      setState((prev) => ({
        ...prev,
        assignments: [newAsg, ...prev.assignments],
      }));
    },
    []
  );

  const deleteAssignment = useCallback((assignmentId: string) => {
    setState((prev) => ({
      ...prev,
      assignments: prev.assignments.filter((a) => a.id !== assignmentId),
    }));
  }, []);

  const createCustomLesson = useCallback(
    (input: Omit<Lesson, "id" | "source">) => {
      const newLesson: Lesson = {
        ...input,
        id: `lesson-custom-${Date.now()}`,
        source: "coach_custom",
      };
      setState((prev) => ({
        ...prev,
        lessons: [newLesson, ...prev.lessons],
      }));
    },
    []
  );

  const deleteLesson = useCallback((lessonId: string) => {
    setState((prev) => ({
      ...prev,
      lessons: prev.lessons.filter((l) => l.id !== lessonId),
    }));
  }, []);

  const createCustomPuzzle = useCallback(
    (input: Omit<TacticalPuzzle, "id" | "source">) => {
      const newPuzzle: TacticalPuzzle = {
        ...input,
        id: `pzl-custom-${Date.now()}`,
        source: "ssci_custom",
      };
      setState((prev) => ({
        ...prev,
        puzzles: [newPuzzle, ...prev.puzzles],
      }));
    },
    []
  );

  const deletePuzzle = useCallback((puzzleId: string) => {
    setState((prev) => ({
      ...prev,
      puzzles: prev.puzzles.filter((p) => p.id !== puzzleId),
    }));
  }, []);

  const addStudent = useCallback(
    (
      name: string,
      username: string,
      age: number,
      classId: string,
      customId?: string
    ) => {
      setState((prev) => {
        if (
          prev.students.some(
            (s) => s.username.toLowerCase() === username.toLowerCase()
          )
        ) {
          return prev;
        }
        const newStu: StudentRecord = {
          id: customId ?? `stu-${Date.now()}`,
          username: username.toLowerCase(),
          name,
          age,
          classId,
          xp: 0,
          weeklyXp: 0,
          streak: 1,
          streakFreezeLeft: 1,
          puzzleRating: 600,
          lastActive: "Baru bergabung",
          completedLessons: {},
          solvedPuzzleIds: [],
          completedDrillIds: [],
          themeStats: {
            mateIn1: { attempts: 0, solved: 0 },
            mateIn2: { attempts: 0, solved: 0 },
            fork: { attempts: 0, solved: 0 },
            pin: { attempts: 0, solved: 0 },
            skewer: { attempts: 0, solved: 0 },
            hangingPiece: { attempts: 0, solved: 0 },
            discoveredAttack: { attempts: 0, solved: 0 },
            promotion: { attempts: 0, solved: 0 },
          },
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
    []
  );

  const deleteStudentByUsername = useCallback((username: string) => {
    setState((prev) => ({
      ...prev,
      students: prev.students.filter(
        (s) => s.username.toLowerCase() !== username.toLowerCase()
      ),
    }));
  }, []);

  const moveStudentClass = useCallback((studentId: string, classId: string) => {
    setState((prev) => ({
      ...prev,
      students: prev.students.map((s) =>
        s.id === studentId ? { ...s, classId } : s
      ),
    }));
  }, []);

  const createClassRoom = useCallback((input: Omit<ClassRoom, "id">) => {
    const newCls: ClassRoom = {
      ...input,
      id: `cls-${Date.now()}`,
    };
    setState((prev) => ({
      ...prev,
      classes: [...prev.classes, newCls],
    }));
  }, []);

  const updateClassRoom = useCallback(
    (id: string, patch: Partial<Omit<ClassRoom, "id">>) => {
      setState((prev) => ({
        ...prev,
        classes: prev.classes.map((c) =>
          c.id === id ? { ...c, ...patch } : c
        ),
      }));
    },
    []
  );

  const deleteClassRoom = useCallback((id: string) => {
    setState((prev) => {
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
  }, []);

  const setGlobalAiQuota = useCallback((limit: number) => {
    const clamped = Math.max(1, Math.min(50, limit));
    setState((prev) => ({
      ...prev,
      globalAiDailyLimit: clamped,
      students: prev.students.map((s) => ({
        ...s,
        aiCoachDailyLimit: clamped,
      })),
    }));
  }, []);

  const resetWeeklyLeaderboard = useCallback(() => {
    setState((prev) => ({
      ...prev,
      students: prev.students.map((s) => ({
        ...s,
        weeklyXp: 0,
        streakFreezeLeft: 1,
      })),
    }));
  }, []);

  const resetDemoData = useCallback(() => {
    window.localStorage.removeItem(STORAGE_KEY);
    setState(DEFAULT_STATE);
  }, []);

  const activeStudent = useMemo(
    () =>
      state.students.find((s) => s.id === state.activeStudentId) ??
      state.students[0],
    [state.activeStudentId, state.students]
  );

  const activeClass = useMemo(
    () =>
      state.classes.find((c) => c.id === activeStudent.classId) ??
      state.classes[0],
    [state.classes, activeStudent.classId]
  );

  const value: SsciContextValue = {
    ...state,
    activeStudent,
    activeClass,
    setRole,
    setActiveStudentId,
    toggleSoundMuted,
    completeLesson,
    recordPuzzleAttempt,
    completeDrill,
    consumeAiCoachQuota,
    createAssignment,
    deleteAssignment,
    createCustomLesson,
    deleteLesson,
    createCustomPuzzle,
    deletePuzzle,
    addStudent,
    deleteStudentByUsername,
    moveStudentClass,
    createClassRoom,
    updateClassRoom,
    deleteClassRoom,
    setGlobalAiQuota,
    resetWeeklyLeaderboard,
    addAuditLog,
    resetDemoData,
  };

  return <SsciContext.Provider value={value}>{children}</SsciContext.Provider>;
}

export function useSsci() {
  const ctx = useContext(SsciContext);
  if (!ctx) throw new Error("useSsci must be used inside SsciProvider");
  return ctx;
}
