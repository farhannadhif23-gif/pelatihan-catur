import { describe, expect, it, vi } from "vitest";
import {
  DEFAULT_PREFS,
  INIT_AUDIT_LOG_ID,
  PENDING_INIT_AUDIT_LOG,
  applyAuditedPuzzles,
  applyCurriculumSeeds,
  applyLocalMirror,
  applyStudentDelta,
  applyWorkspaceSnapshot,
  auditPuzzle,
  buildCurriculumSeed,
  buildInitAuditLog,
  createBaseState,
  diffStudents,
  isMirrorUsable,
  mergeLessonsWithSeeds,
  mergeMirrorStudents,
  mergePuzzlesWithSeeds,
  parseStoredPrefs,
  prepareWorkspaceSave,
  readLocalMirror,
  replaceInitAuditLog,
  runTimeSliced,
  shouldSyncPuzzleToServer,
  type CurriculumSeed,
  type InitialSessionHint,
  type PersistedState,
  type SeedFillKey,
  type StoredMirror,
} from "@/lib/store-helpers";
import { createEmptyThemeStats } from "@/types/ssci";
import type {
  Assignment,
  ClassRoom,
  CoachProfile,
  Lesson,
  PracticeDrill,
  StudentRecord,
  TacticalPuzzle,
} from "@/types/ssci";

// ---------- fixtures ----------

const lesson = (id: string, source: Lesson["source"] = "ssci_seed"): Lesson => ({
  id,
  track: "Pemula",
  unit: "Unit 1",
  title: `Materi ${id}`,
  description: "",
  durationMinutes: 4,
  xpReward: 40,
  source,
  steps: [],
});

const puzzle = (id: string, patch: Partial<TacticalPuzzle> = {}): TacticalPuzzle => ({
  id,
  title: `Puzzle ${id}`,
  source: "ssci_custom",
  theme: "fork",
  rating: 800,
  fen: "4k3/8/8/8/8/8/8/4K3 w - - 0 1",
  moves: [],
  orientation: "white",
  hint: "",
  explanation: "",
  status: "published",
  ...patch,
});

const drill = (id: string): PracticeDrill => ({
  id,
  title: `Drill ${id}`,
  category: "Endgame",
  description: "",
  fen: "4k3/8/8/8/8/8/8/4K3 w - - 0 1",
  orientation: "white",
  goalText: "",
  recommendedBotId: "bot-pemula",
  xpReward: 20,
});

const classroom = (id: string): ClassRoom => ({
  id,
  name: `Kelas ${id}`,
  schedule: "Sabtu",
  level: "Pemula",
  coachName: "Admin SSCI",
});

const coach = (id: string): CoachProfile => ({ id, name: `Pelatih ${id}` });

const assignment = (id: string, classId: string): Assignment => ({
  id,
  classId,
  title: `PR ${id}`,
  coachName: "Admin SSCI",
  dueDate: "2027-01-03",
  puzzleTargetCount: 5,
  xpBonus: 30,
  createdAt: "2026-12-27",
});

function makeStudent(i: number): StudentRecord {
  const solvedPuzzleIds = Array.from({ length: 20 }, (_, k) => `pzl-${k}`);
  const puzzleStars: Record<string, number> = {};
  for (const id of solvedPuzzleIds) puzzleStars[id] = 1 + (i % 3);
  return {
    id: `stu-${i}`,
    username: `siswa${i}`,
    name: `Siswa ${i}`,
    age: 9,
    classId: "cls-a",
    xp: 100 + i,
    weeklyXp: 10 + i,
    streak: 2,
    longestStreak: 5,
    streakFreezeLeft: 1,
    puzzleRating: 800 + i,
    // Far enough in the past that the relative label is the date itself, whatever day the test runs.
    lastActive: "2020-01-01",
    lastActiveDate: "2020-01-01",
    completedLessons: { "lesson-a": { stars: 3, completedAt: "2026-12-20" } },
    solvedPuzzleIds,
    puzzleStars,
    completedDrillIds: ["drill-a"],
    sparringWins: { "bot-pemula": 1 },
    placementDone: true,
    themeStats: createEmptyThemeStats(),
    assignmentProgress: {},
    earnedBadgeIds: ["badge-first-lesson"],
    aiCoachQuotaUsedToday: 0,
    aiCoachDailyLimit: 8,
  };
}

const makeSeeds = (): CurriculumSeed =>
  buildCurriculumSeed({
    SEED_LESSONS: [lesson("seed-l1"), lesson("seed-l2")],
    SEED_PUZZLES: [puzzle("seed-p1"), puzzle("seed-p2")],
    SEED_DRILLS: [drill("seed-d1")],
    INITIAL_CLASSES: [classroom("cls-seed")],
    INITIAL_COACHES: [coach("coach-seed")],
    INITIAL_ASSIGNMENTS: [assignment("asg-seed", "cls-seed")],
  });

const adminSession: InitialSessionHint = { id: "acc-admin", role: "admin" };
const studentSession: InitialSessionHint = {
  id: "acc-stu-7",
  role: "student",
  studentId: "stu-7",
};

function stateWith(patch: Partial<PersistedState>, seeds: CurriculumSeed | null = null): PersistedState {
  return { ...createBaseState(seeds, adminSession), ...patch };
}

/** Verbatim copy of the previous JSON-based diff (store.tsx:195-207) used as an oracle. */
function legacyDiffStudents(before: StudentRecord[], after: StudentRecord[]) {
  const previous = new Map(before.map((student) => [student.id, student]));
  const currentIds = new Set(after.map((student) => student.id));
  const upserts = after.flatMap((student) => {
    const old = previous.get(student.id);
    if (!old) return [student];
    const entries = Object.entries(student).filter(
      ([key, value]) =>
        key !== "id" && JSON.stringify(value) !== JSON.stringify(old[key as keyof StudentRecord])
    );
    return entries.length ? [{ id: student.id, ...Object.fromEntries(entries) }] : [];
  });
  return {
    upserts,
    deletedIds: before.filter((student) => !currentIds.has(student.id)).map((student) => student.id),
  };
}

/** FIDE result with just enough shape for auditPuzzle's needs. */
const fideOk = { valid: true, sideToMove: "w" as const, checks: [], errors: [], sanMoves: [], finalFen: "4k3/8/8/8/8/8/8/4K3 b - - 0 1", endsInCheckmate: false };
const fideBad = { ...fideOk, valid: false, finalFen: null };
const tactics = (status: "pass" | "warning" | "fail", evalAfterCp = 310) => ({
  verified: status !== "fail",
  status,
  evalAfterCp,
  isCheckmate: false,
  message: "",
});

// ---------- F2-28: preferences ----------

describe("parseStoredPrefs", () => {
  it("returns null when nothing (usable) is stored so defaults are kept", () => {
    expect(parseStoredPrefs(null)).toBeNull();
    expect(parseStoredPrefs(undefined)).toBeNull();
    expect(parseStoredPrefs("")).toBeNull();
    expect(parseStoredPrefs("{not json")).toBeNull();
    expect(parseStoredPrefs("null")).toBeNull();
    expect(parseStoredPrefs("42")).toBeNull();
    expect(parseStoredPrefs('"text"')).toBeNull();
  });

  it("normalises a stored object the same way the inline reader did", () => {
    expect(parseStoredPrefs("{}")).toEqual(DEFAULT_PREFS);
    expect(parseStoredPrefs('{"soundMuted":1,"ttsEnabled":false,"boardTheme":"green"}')).toEqual({
      soundMuted: true,
      ttsEnabled: false,
      boardTheme: "green",
    });
    expect(parseStoredPrefs('{"soundMuted":0,"ttsEnabled":true,"boardTheme":"blue"}')).toEqual({
      soundMuted: false,
      ttsEnabled: true,
      boardTheme: "blue",
    });
  });

  it("falls back to the wood theme for unknown values", () => {
    expect(parseStoredPrefs('{"boardTheme":"neon"}')?.boardTheme).toBe("wood");
    expect(parseStoredPrefs('{"boardTheme":123}')?.boardTheme).toBe("wood");
  });
});

// ---------- F2-26: student diff ----------

describe("diffStudents", () => {
  it("reports nothing when every record is the same object", () => {
    const students = Array.from({ length: 100 }, (_, i) => makeStudent(i));
    expect(diffStudents(students, students)).toEqual({ upserts: [], deletedIds: [] });
  });

  it("emits only the changed fields of a changed student", () => {
    const before = [makeStudent(1), makeStudent(2)];
    const after = [before[0], { ...before[1], xp: before[1].xp + 15, weeklyXp: before[1].weeklyXp + 15 }];
    expect(diffStudents(before, after)).toEqual({
      upserts: [{ id: "stu-2", xp: before[1].xp + 15, weeklyXp: before[1].weeklyXp + 15 }],
      deletedIds: [],
    });
  });

  it("emits a whole record for a new student and ids for removed ones", () => {
    const a = makeStudent(1);
    const b = makeStudent(2);
    const c = makeStudent(3);
    expect(diffStudents([a, b], [a, c])).toEqual({ upserts: [c], deletedIds: ["stu-2"] });
  });

  it("detects nested changes inside maps", () => {
    const before = [makeStudent(1)];
    const after = [{ ...before[0], solvedPuzzleIds: [...before[0].solvedPuzzleIds, "pzl-new"] }];
    const { upserts } = diffStudents(before, after);
    expect(upserts).toHaveLength(1);
    expect(upserts[0].id).toBe("stu-1");
    expect(upserts[0].solvedPuzzleIds).toEqual(after[0].solvedPuzzleIds);
    expect("xp" in upserts[0]).toBe(false);
  });

  it("follows JSON.stringify semantics for key order and undefined-valued keys", () => {
    const before = [makeStudent(1)];
    // Key order alone is not a change.
    const reordered = {
      ...before[0],
      completedLessons: Object.fromEntries(Object.entries(before[0].completedLessons).reverse()),
    };
    expect(diffStudents(before, [reordered]).upserts).toEqual([]);
    // A key holding undefined on both sides is not a change either (the oracle agrees).
    const hollow = { ...before[0], note: undefined };
    expect(diffStudents(before, [hollow]).upserts).toEqual([]);
    expect(legacyDiffStudents(before, [hollow]).upserts).toEqual([]);
    // Dropping a value that used to exist is a change, exactly like before.
    const dropped = { ...before[0], sparringWins: undefined };
    const { upserts } = diffStudents(before, [dropped]);
    expect(upserts.map((u) => u.id)).toEqual(["stu-1"]);
    expect(Object.keys(upserts[0])).toEqual(["id", "sparringWins"]);
    expect(Object.keys(legacyDiffStudents(before, [dropped]).upserts[0])).toEqual(["id", "sparringWins"]);
  });

  it("matches the legacy JSON-based diff on mixed changes", () => {
    const before = Array.from({ length: 30 }, (_, i) => makeStudent(i));
    const after = before
      .filter((s) => s.id !== "stu-4")
      .map((s) =>
        s.id === "stu-7"
          ? { ...s, xp: s.xp + 15, streak: s.streak + 1 }
          : s.id === "stu-9"
            ? { ...s, earnedBadgeIds: [...s.earnedBadgeIds, "badge-new"] }
            : { ...s }
      );
    after.push(makeStudent(100));
    const normalize = (r: { upserts: unknown[]; deletedIds: string[] }) => ({
      deletedIds: r.deletedIds,
      upserts: [...r.upserts]
        .map((u) => u as Record<string, unknown>)
        .sort((x, y) => String(x.id).localeCompare(String(y.id)))
        .map((u) => Object.keys(u).sort()),
    });
    expect(normalize(diffStudents(before, after))).toEqual(normalize(legacyDiffStudents(before, after)));
  });
});

// ---------- F2-26: save slice and local mirror ----------

describe("prepareWorkspaceSave", () => {
  const seedIds = new Set(["seed-p1", "seed-p2"]);

  it("a student uploads and mirrors only their own record", () => {
    const students = Array.from({ length: 100 }, (_, i) => makeStudent(i));
    const state = stateWith({ students, lessons: [lesson("c1", "coach_custom")], classes: [classroom("cls-a")] });
    const result = prepareWorkspaceSave({ state, session: studentSession, seedPuzzleIds: seedIds, lastSavedStudents: students });
    expect(result).not.toBeNull();
    const { body, mirror } = unwrap(result);
    expect(body).toEqual({ scope: "student_self", studentSelf: students[7] });
    expect(mirror).toEqual({
      sessionOwnerId: "acc-stu-7",
      role: "student",
      activeStudentId: state.activeStudentId,
      students: [students[7]],
    });
    expect(JSON.stringify(mirror).length).toBeLessThan(2_000);
  });

  it("returns null when the signed-in student has no record", () => {
    const state = stateWith({ students: [makeStudent(1)] });
    expect(
      prepareWorkspaceSave({ state, session: studentSession, seedPuzzleIds: seedIds, lastSavedStudents: [] })
    ).toBeNull();
  });

  it("a staff upload keeps the same server payload shape as before", () => {
    const editedSeed = puzzle("seed-p1", { editedByAdmin: true });
    const imported = puzzle("imp-1", { source: "lichess_cc0" });
    const draftSeed = puzzle("seed-p2");
    const customLesson = lesson("c1", "coach_custom");
    const state = stateWith({
      students: [makeStudent(1), makeStudent(2)],
      lessons: [customLesson, lesson("seed-l1")],
      puzzles: [editedSeed, imported, draftSeed],
      archivedLessonIds: ["seed-l2"],
      archivedPuzzleIds: ["seed-x"],
      assignments: [assignment("asg-1", "cls-a")],
      classes: [classroom("cls-a")],
      coaches: [coach("c1")],
      globalAiDailyLimit: 12,
      auditLogs: [buildInitAuditLog(1, 2, 3)],
    });
    const { body } = unwrap(
      prepareWorkspaceSave({ state, session: adminSession, seedPuzzleIds: seedIds, lastSavedStudents: state.students })
    );
    expect(body.scope).toBe("staff_workspace");
    if (body.scope !== "staff_workspace") throw new Error("unreachable");
    expect(body.workspace).toEqual({
      lessons: [customLesson],
      puzzles: [editedSeed, imported],
      archivedLessonIds: ["seed-l2"],
      archivedPuzzleIds: ["seed-x"],
      assignments: [assignment("asg-1", "cls-a")],
      classes: [classroom("cls-a")],
      coaches: [coach("c1")],
      globalAiDailyLimit: 12,
      auditLogs: [buildInitAuditLog(1, 2, 3)],
      studentChanges: { upserts: [], deletedIds: [] },
    });
  });

  it("a staff mirror holds only the changed students, not the whole roster", () => {
    const students = Array.from({ length: 100 }, (_, i) => makeStudent(i));
    const changed = { ...students[3], xp: students[3].xp + 15 };
    const added = makeStudent(200);
    const roster = students.slice(0, 50).map((s) => (s.id === "stu-3" ? changed : s));
    roster.push(added);
    const state = stateWith({ students: roster, classes: [classroom("cls-a")] });
    const { body, mirror } = unwrap(
      prepareWorkspaceSave({
        state,
        session: adminSession,
        seedPuzzleIds: seedIds,
        lastSavedStudents: students,
      })
    );
    expect(mirror.sessionOwnerId).toBe("acc-admin");
    expect(mirror.studentDelta).toBe(true);
    expect(mirror.students).toEqual([changed, added]);
    expect(mirror.deletedStudentIds).toEqual(students.slice(50).map((s) => s.id));
    expect(mirror.classes).toEqual([classroom("cls-a")]);
    if (body.scope === "staff_workspace") {
      expect(body.workspace.studentChanges.upserts.map((u) => u.id)).toEqual(["stu-3", "stu-200"]);
    }
    const full = JSON.stringify({ ...mirror, students: state.students }).length;
    expect(JSON.stringify(mirror).length).toBeLessThan(full / 10);
  });

  it("treats every puzzle as server-owned while seed ids are unknown", () => {
    const state = stateWith({ puzzles: [puzzle("seed-p1"), puzzle("imp-1")], classes: [classroom("cls-a")] });
    const { body } = unwrap(
      prepareWorkspaceSave({ state, session: adminSession, seedPuzzleIds: null, lastSavedStudents: [] })
    );
    if (body.scope === "staff_workspace") expect(body.workspace.puzzles.map((p) => p.id)).toEqual(["seed-p1", "imp-1"]);
    expect(shouldSyncPuzzleToServer(puzzle("seed-p1"), null)).toBe(true);
    expect(shouldSyncPuzzleToServer(puzzle("seed-p1"), seedIds)).toBe(false);
    expect(shouldSyncPuzzleToServer(puzzle("seed-p1", { editedByAdmin: true }), seedIds)).toBe(true);
    expect(shouldSyncPuzzleToServer(puzzle("imp-1"), seedIds)).toBe(true);
  });
});

describe("applyStudentDelta and mergeMirrorStudents", () => {
  const base = [makeStudent(1), makeStudent(2), makeStudent(3)];

  it("applies changed, new and deleted students onto a base roster", () => {
    const changed = { ...base[1], xp: 999 };
    const added = makeStudent(9);
    expect(applyStudentDelta(base, [changed, added], ["stu-1"])).toEqual([changed, base[2], added]);
  });

  it("replaces the roster for a legacy full mirror", () => {
    expect(mergeMirrorStudents({ students: [makeStudent(5)] }, base, adminSession)).toEqual([makeStudent(5)]);
  });

  it("keeps the roster when a compact mirror carries no student data", () => {
    expect(mergeMirrorStudents({ sessionOwnerId: "acc-admin" }, base, adminSession)).toEqual(base);
  });

  it("a student mirror restores only the signed-in student", () => {
    expect(mergeMirrorStudents({ students: base }, [makeStudent(7)], studentSession)).toEqual([]);
    expect(mergeMirrorStudents({ students: [makeStudent(7), ...base] }, [], studentSession)).toEqual([makeStudent(7)]);
  });
});

describe("mirror ownership", () => {
  it("accepts a mirror written by the same account", () => {
    expect(isMirrorUsable({ sessionOwnerId: "acc-admin", role: "admin" }, adminSession)).toBe(true);
    expect(isMirrorUsable({ sessionOwnerId: "acc-stu-7", role: "student" }, studentSession)).toBe(true);
  });
  it("rejects another account's mirror and a role escalation", () => {
    expect(isMirrorUsable({ sessionOwnerId: "other", role: "admin" }, adminSession)).toBe(false);
    expect(isMirrorUsable({ sessionOwnerId: "acc-stu-7", role: "admin" }, studentSession)).toBe(false);
    expect(isMirrorUsable(null, studentSession)).toBe(false);
  });
  it("reads valid JSON and, like before, ignores only unparsable or null content", () => {
    expect(readLocalMirror('{"sessionOwnerId":"x"}')).toEqual({ sessionOwnerId: "x" });
    expect(readLocalMirror("{oops")).toBeNull();
    expect(readLocalMirror("null")).toBeNull();
    expect(readLocalMirror(null)).toBeNull();
    // Garbage written by something else is handed back so the owner check removes it.
    expect(readLocalMirror('"stranger"')).toBe("stranger");
    expect(isMirrorUsable(unwrap(readLocalMirror('"stranger"')), adminSession)).toBe(false);
  });
});

/** Unwrap a result the test has just asserted to exist. */
function unwrap<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) throw new Error("expected a value");
  return value;
}

// ---------- F2-11: puzzle audit ----------

describe("auditPuzzle", () => {
  const verifier = {
    validatePuzzleFide: vi.fn(() => fideOk),
    verifyPuzzleTacticsSync: vi.fn(() => tactics("pass")),
  };

  it("publishes a puzzle that passes FIDE and tactical checks", () => {
    const source = puzzle("p1", { status: "needs_review" });
    const out = auditPuzzle(source, verifier);
    expect(out.passed).toBe(true);
    expect(out.puzzle).toEqual({
      ...source,
      status: "published",
      isEngineVerified: true,
      engineEvalCp: 310,
    });
    expect(source.status).toBe("needs_review");
  });

  it("keeps a draft as draft when it passes", () => {
    const out = auditPuzzle(puzzle("p1", { status: "draft" }), verifier);
    expect(out.puzzle.status).toBe("draft");
    expect(out.passed).toBe(true);
  });

  it("a tactical warning still counts as passed", () => {
    const warn = { validatePuzzleFide: () => fideOk, verifyPuzzleTacticsSync: () => tactics("warning", 150) };
    expect(auditPuzzle(puzzle("p1"), warn)).toMatchObject({ passed: true, puzzle: { status: "published", engineEvalCp: 150 } });
  });

  it("flags a puzzle whose FIDE check fails without running the search", () => {
    const bad = { validatePuzzleFide: vi.fn(() => fideBad), verifyPuzzleTacticsSync: vi.fn() };
    const source = puzzle("p1", { status: "published", isEngineVerified: true, engineEvalCp: 5 });
    const out = auditPuzzle(source, bad);
    expect(out.passed).toBe(false);
    // Same as before: a flagged puzzle keeps its previous eval, only status/verification change.
    expect(out.puzzle).toEqual({ ...source, status: "needs_review", isEngineVerified: false });
    expect(bad.verifyPuzzleTacticsSync).not.toHaveBeenCalled();
  });

  it("flags a puzzle whose tactical check fails", () => {
    const fail = { validatePuzzleFide: () => fideOk, verifyPuzzleTacticsSync: () => tactics("fail") };
    expect(auditPuzzle(puzzle("p1"), fail).passed).toBe(false);
  });
});

describe("applyAuditedPuzzles", () => {
  it("replaces by id, keeps untouched puzzles and never resurrects deleted ones", () => {
    const a = puzzle("a");
    const b = puzzle("b");
    const c = puzzle("c");
    const audited = [puzzle("a", { isEngineVerified: true }), puzzle("gone", { isEngineVerified: true })];
    const next = applyAuditedPuzzles(stateWith({ puzzles: [a, b, c] }), audited);
    expect(next.puzzles).toEqual([audited[0], b, c]);
  });
});

describe("runTimeSliced", () => {
  function fakeClock(stepMs: number) {
    let t = 0;
    return {
      now: () => {
        const at = t;
        t += stepMs;
        return at;
      },
      set: (v: number) => {
        t = v;
      },
    };
  }

  it("keeps working inside the budget and yields once it is exhausted", async () => {
    const clock = fakeClock(30);
    const yieldFn = vi.fn(async () => {});
    const seen: number[] = [];
    const out = await runTimeSliced(
      [1, 2, 3, 4, 5],
      (n) => {
        seen.push(n);
        return n * 10;
      },
      { budgetMs: 50, now: clock.now, yieldFn }
    );
    // 30 < 50 keeps going, the second item lands at 60 >= 50 so the slice ends after two items.
    expect(seen).toEqual([1, 2, 3, 4, 5]);
    expect(out).toEqual({ results: [10, 20, 30, 40, 50], completed: 5, cancelled: false });
    expect(yieldFn).toHaveBeenCalledTimes(2);
  });

  it("always finishes at least one item per slice even when a single item overruns", async () => {
    const clock = fakeClock(500);
    const yieldFn = vi.fn(async () => {});
    const onProgress = vi.fn();
    await runTimeSliced(["a", "b", "c"], (s) => s, { budgetMs: 10, now: clock.now, yieldFn, onProgress });
    expect(yieldFn).toHaveBeenCalledTimes(2);
    expect(onProgress.mock.calls.map((c) => c[0])).toEqual([1, 2, 3]);
  });

  it("stops when asked to cancel and reports what was completed", async () => {
    let cancel = false;
    const processed: string[] = [];
    const out = await runTimeSliced(
      ["a", "b", "c", "d"],
      (s) => {
        processed.push(s);
        if (s === "b") cancel = true;
        return s.toUpperCase();
      },
      { budgetMs: 0, now: () => 0, yieldFn: async () => {}, shouldCancel: () => cancel }
    );
    expect(processed).toEqual(["a", "b"]);
    expect(out).toEqual({ results: ["A", "B"], completed: 2, cancelled: true });
  });

  it("does not yield for an empty list and lets step errors surface", async () => {
    const yieldFn = vi.fn(async () => {});
    expect(await runTimeSliced([], () => 1, { yieldFn })).toEqual({ results: [], completed: 0, cancelled: false });
    expect(yieldFn).not.toHaveBeenCalled();
    await expect(
      runTimeSliced([1], () => {
        throw new Error("boom");
      }, { yieldFn })
    ).rejects.toThrow("boom");
  });
});

// ---------- F2-8: curriculum seeds ----------

describe("seed merges", () => {
  it("merges custom lessons in front of non-archived seeds and drops saved seed copies", () => {
    const custom = lesson("c1", "coach_custom");
    const stale = { ...lesson("seed-l1"), title: "stale copy" };
    const out = mergeLessonsWithSeeds([custom, stale, lesson("seed-l2")], ["seed-l2"], [lesson("seed-l1"), lesson("seed-l2")]);
    expect(out.map((l) => l.id)).toEqual(["c1", "seed-l1"]);
    expect(out[1].title).toBe("Materi seed-l1");
  });

  it("normalises the legacy track name of custom lessons", () => {
    const legacy = { ...lesson("c1", "coach_custom"), track: "Endgame & Strategi" as unknown as Lesson["track"] };
    expect(mergeLessonsWithSeeds([legacy], [], [])[0].track).toBe("Taktik Dasar");
  });

  it("keeps non-seed puzzles, prefers source seeds unless an admin edited them, and honours the archive", () => {
    const edited = { ...puzzle("seed-p1"), editedByAdmin: true, title: "edited" };
    const imported = puzzle("imp-1", { source: "lichess_cc0" });
    const seeds = [puzzle("seed-p1"), puzzle("seed-p2"), puzzle("seed-p3")];
    const out = mergePuzzlesWithSeeds([edited, imported, puzzle("archived-x"), { ...puzzle("seed-p2") }], ["seed-p2", "archived-x"], seeds);
    expect(out.map((p) => p.id)).toEqual(["imp-1", "seed-p1", "seed-p3"]);
    expect(out[1].title).toBe("edited");
    expect(out[2].title).toBe("Puzzle seed-p3");
  });

  it("with no seeds available yet simply returns the saved, non-archived puzzles", () => {
    const saved = [puzzle("seed-p1"), puzzle("imp-1"), puzzle("archived-x")];
    expect(mergePuzzlesWithSeeds(saved, ["archived-x"], []).map((p) => p.id)).toEqual(["seed-p1", "imp-1"]);
  });

  it("builds id sets and the initial audit log from the curriculum", () => {
    const seeds = makeSeeds();
    expect([...seeds.lessonIds]).toEqual(["seed-l1", "seed-l2"]);
    expect(seeds.puzzleIds.has("seed-p2")).toBe(true);
    expect(seeds.initAuditLog).toEqual(buildInitAuditLog(2, 2, 1));
    expect(seeds.initAuditLog.id).toBe(INIT_AUDIT_LOG_ID);
    expect(seeds.initAuditLog.detail).toBe("Kurikulum aktif (2 Materi, 2 Puzzle terverifikasi, 1 Drill).");
  });

  it("creates an empty base state with a placeholder log before seeds are known", () => {
    const base = createBaseState(null, adminSession);
    expect(base).toMatchObject({ role: "admin", lessons: [], puzzles: [], drills: [], classes: [], coaches: [], assignments: [], students: [] });
    expect(base.auditLogs).toEqual([PENDING_INIT_AUDIT_LOG]);
    expect(createBaseState(makeSeeds(), studentSession)).toMatchObject({
      role: "student",
      activeStudentId: "stu-7",
      drills: [drill("seed-d1")],
      auditLogs: [buildInitAuditLog(2, 2, 1)],
    });
  });

  it("swaps only the placeholder initial log for the real one", () => {
    const serverLog = { id: "log-9", timestamp: "t", actor: "a", action: "x", detail: "d" };
    const init = buildInitAuditLog(2, 2, 1);
    expect(replaceInitAuditLog([serverLog, PENDING_INIT_AUDIT_LOG], init)).toEqual([serverLog, init]);
    const stored = { ...init, detail: "Kurikulum aktif (50 Materi, 500 Puzzle terverifikasi, 50 Drill)." };
    expect(replaceInitAuditLog([stored, serverLog], init)).toEqual([stored, serverLog]);
  });
});

describe("applyWorkspaceSnapshot", () => {
  const seeds = makeSeeds();

  it("works without seeds and remembers which slices still need them", () => {
    const base = createBaseState(null, adminSession);
    const custom = lesson("c1", "coach_custom");
    const applied = applyWorkspaceSnapshot(
      base,
      { storageMode: "postgresql", workspace: { lessons: [custom], students: [makeStudent(1)] } },
      adminSession,
      null
    );
    expect(applied.pendingSeedKeys).toEqual(["classes", "coaches", "assignments"]);
    expect(applied.nextState).toMatchObject({ lessons: [custom], drills: [], classes: [], students: [makeStudent(1)], activeStudentId: "stu-1" });
    expect(applied.syncedStudents).toEqual([makeStudent(1)]);
  });

  it("does not treat an empty array sent by the server as missing", () => {
    const applied = applyWorkspaceSnapshot(
      createBaseState(null, studentSession),
      { workspace: { classes: [], assignments: [], coaches: [coach("c")] } },
      studentSession,
      null
    );
    expect(applied.pendingSeedKeys).toEqual([]);
    expect(applied.nextState).toMatchObject({ classes: [], assignments: [], coaches: [coach("c")], auditLogs: [] });
  });

  it("merges seeds immediately when they are already loaded", () => {
    const applied = applyWorkspaceSnapshot(
      createBaseState(seeds, adminSession),
      { workspace: { lessons: [lesson("c1", "coach_custom")], archivedLessonIds: ["seed-l2"], students: [makeStudent(1)] }, aiQuota: { used: 3, limit: 9 } },
      { ...adminSession, role: "student", studentId: "stu-1" },
      seeds
    );
    expect(applied.pendingSeedKeys).toEqual([]);
    expect(applied.nextState.lessons.map((l) => l.id)).toEqual(["c1", "seed-l1"]);
    expect(applied.nextState.drills.map((d) => d.id)).toEqual(["seed-d1"]);
    expect(applied.nextState.students[0]).toMatchObject({ aiCoachQuotaUsedToday: 3, aiCoachDailyLimit: 9 });
  });

  it("without a workspace payload only the AI quota is refreshed", () => {
    const prev = stateWith({ students: [makeStudent(1), makeStudent(2)], globalAiDailyLimit: 8 });
    const applied = applyWorkspaceSnapshot(prev, { aiQuota: { used: 2, limit: 5 } }, { ...studentSession, studentId: "stu-2" }, null);
    expect(applied.syncedStudents).toBeNull();
    expect(applied.nextState.globalAiDailyLimit).toBe(5);
    expect(applied.nextState.students.map((s) => [s.id, s.aiCoachQuotaUsedToday, s.aiCoachDailyLimit])).toEqual([["stu-1", 0, 8], ["stu-2", 2, 5]]);
  });
});

describe("applyLocalMirror", () => {
  const seeds = makeSeeds();

  it("restores a legacy full mirror with seeds available", () => {
    const prev = createBaseState(seeds, adminSession);
    const parsed: StoredMirror = {
      sessionOwnerId: "acc-admin",
      role: "admin",
      activeStudentId: "stu-2",
      lessons: [lesson("c1", "coach_custom")],
      puzzles: [puzzle("imp-1")],
      classes: [classroom("cls-live")],
      coaches: [],
      assignments: [assignment("asg-live", "cls-live")],
      students: [makeStudent(2), makeStudent(3)],
      auditLogs: [],
    };
    const { nextState, pendingSeedKeys } = applyLocalMirror(prev, parsed, adminSession, seeds);
    // Seeds were already available, so nothing is left unresolved.
    expect(pendingSeedKeys).toEqual([]);
    expect(nextState).toMatchObject({
      role: "admin",
      activeStudentId: "stu-2",
      classes: [classroom("cls-live")],
      coaches: [coach("coach-seed")],
      assignments: [assignment("asg-live", "cls-live")],
      students: [makeStudent(2), makeStudent(3)],
      auditLogs: [],
    });
    expect(nextState.lessons.map((l) => l.id)).toEqual(["c1", "seed-l1", "seed-l2"]);
  });

  it("without seeds the fallbacks are deferred until the curriculum arrives", () => {
    const prev = createBaseState(null, adminSession);
    const { nextState, pendingSeedKeys } = applyLocalMirror(prev, { sessionOwnerId: "acc-admin", role: "admin" }, adminSession, null);
    expect(pendingSeedKeys).toEqual(["classes", "coaches", "assignments"]);
    expect(nextState.classes).toEqual([]);
    const filled = applyCurriculumSeeds(nextState, seeds, pendingSeedKeys);
    expect(filled.classes).toEqual([classroom("cls-seed")]);
    expect(filled.coaches).toEqual([coach("coach-seed")]);
    expect(filled.assignments).toEqual([assignment("asg-seed", "cls-seed")]);
  });

  it("an empty mirror list falls back to the seed, matching the previous length check", () => {
    const { nextState, pendingSeedKeys } = applyLocalMirror(
      stateWith({ coaches: [coach("live")] }),
      { sessionOwnerId: "acc-admin", role: "admin", classes: [], coaches: [] },
      adminSession,
      null
    );
    expect(pendingSeedKeys).toEqual(["classes", "coaches", "assignments"]);
    expect(nextState.coaches).toEqual([coach("live")]);
    expect(applyCurriculumSeeds(nextState, seeds, pendingSeedKeys).classes).toEqual([classroom("cls-seed")]);
  });

  it("a compact staff mirror with a student delta updates the base roster", () => {
    const prev = stateWith({ students: [makeStudent(1), makeStudent(2), makeStudent(3)] }, seeds);
    const changed = { ...makeStudent(2), xp: 500 };
    const parsed: StoredMirror = {
      sessionOwnerId: "acc-admin",
      role: "admin",
      studentDelta: true,
      students: [changed, makeStudent(9)],
      deletedStudentIds: ["stu-1"],
      classes: [classroom("cls-a")],
    };
    expect(applyLocalMirror(prev, parsed, adminSession, seeds).nextState.students).toEqual([changed, makeStudent(3), makeStudent(9)]);
  });
});

describe("curriculum and server data arrive in either order", () => {
  const seeds = makeSeeds();
  const custom = lesson("c1", "coach_custom");
  const editedSeed = { ...puzzle("seed-p1"), editedByAdmin: true, title: "edited" };
  const imported = puzzle("imp-1", { source: "lichess_cc0" });
  const serverStudents = [makeStudent(1), makeStudent(2)];

  const ALL_PENDING: SeedFillKey[] = ["classes", "coaches", "assignments"];

  const runBothOrders = (payload: Record<string, unknown> | null, session: InitialSessionHint | null) => {
    // Order A (what happens in production): SSR snapshot first, curriculum chunk afterwards.
    // Like the store, a snapshot is only applied for a signed-in user.
    const a0 = createBaseState(null, session);
    const a1 =
      payload && session
        ? applyWorkspaceSnapshot(a0, { workspace: payload }, session, null)
        : { nextState: a0, pendingSeedKeys: ALL_PENDING, syncedStudents: null };
    const a2 = applyCurriculumSeeds(a1.nextState, seeds, a1.pendingSeedKeys);
    // Order B: curriculum already cached (for example a client-side remount), snapshot afterwards.
    const b0 = createBaseState(seeds, session);
    const b1 = payload && session ? applyWorkspaceSnapshot(b0, { workspace: payload }, session, seeds).nextState : b0;
    return { snapshotFirst: a2, curriculumFirst: b1 };
  };

  it("fresh server: only students, everything else comes from the seed", () => {
    const { snapshotFirst, curriculumFirst } = runBothOrders({ students: serverStudents }, adminSession);
    expect(snapshotFirst).toEqual(curriculumFirst);
    expect(snapshotFirst).toMatchObject({ lessons: seeds.lessons, puzzles: seeds.puzzles, drills: seeds.drills, classes: seeds.classes, coaches: seeds.coaches, assignments: seeds.assignments, students: serverStudents });
    expect(snapshotFirst.auditLogs).toEqual([buildInitAuditLog(2, 2, 1)]);
  });

  it("server with content: custom lessons, an edited seed puzzle and live classes", () => {
    const payload = {
      students: serverStudents,
      lessons: [custom],
      puzzles: [editedSeed, imported],
      archivedLessonIds: ["seed-l2"],
      archivedPuzzleIds: ["seed-p2"],
      classes: [classroom("cls-live")],
      coaches: [coach("coach-live")],
      assignments: [],
      auditLogs: [{ id: "log-9", timestamp: "t", actor: "a", action: "x", detail: "d" }],
    };
    const { snapshotFirst, curriculumFirst } = runBothOrders(payload, adminSession);
    expect(snapshotFirst).toEqual(curriculumFirst);
    expect(snapshotFirst.lessons.map((l) => l.id)).toEqual(["c1", "seed-l1"]);
    expect(snapshotFirst.puzzles.map((p) => [p.id, p.title])).toEqual([
      ["imp-1", "Puzzle imp-1"],
      ["seed-p1", "edited"],
    ]);
    expect(snapshotFirst.classes).toEqual([classroom("cls-live")]);
    expect(snapshotFirst.assignments).toEqual([]);
    expect(snapshotFirst.auditLogs).toEqual(payload.auditLogs);
  });

  it("student session: own class only, empty assignment list stays empty", () => {
    const payload = { lessons: undefined, archivedLessonIds: undefined, classes: [classroom("cls-mine")], assignments: [], puzzles: [], students: serverStudents };
    const { snapshotFirst, curriculumFirst } = runBothOrders(payload, studentSession);
    expect(snapshotFirst).toEqual(curriculumFirst);
    expect(snapshotFirst).toMatchObject({ classes: [classroom("cls-mine")], assignments: [], activeStudentId: "stu-7", auditLogs: [] });
    expect(snapshotFirst.coaches).toEqual(seeds.coaches);
  });

  it("no session at all: defaults come entirely from the seed", () => {
    const { snapshotFirst, curriculumFirst } = runBothOrders(null, null);
    expect(snapshotFirst).toEqual(curriculumFirst);
    expect(snapshotFirst).toMatchObject({ role: "student", lessons: seeds.lessons, puzzles: seeds.puzzles, classes: seeds.classes });
  });
});
