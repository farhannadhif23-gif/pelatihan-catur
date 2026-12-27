import fs from "fs";
import os from "os";
import path from "path";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addDaysToIsoDate, todayWibIso } from "@/lib/security";
import { createEmptyThemeStats, type AnalyzedGameRecord, type GameReviewPly, type StudentRecord } from "@/types/ssci";

const STORE_FILE = path.join("data", "ssci-v3-store.json");

const pgGlobals = globalThis as unknown as {
  __ssciPgClient?: { end(opts?: { timeout?: number }): Promise<void> };
  __ssciDrizzle?: unknown;
  __ssciPgBootstrapped?: boolean;
  __ssciPgBootstrap?: Promise<boolean>;
  __ssciLocalV3Db?: unknown;
};

const tempDirs: string[] = [];
const originalCwd = process.cwd();

let quiet: Array<{ mockRestore(): void }> = [];
beforeEach(() => {
  quiet = [
    vi.spyOn(console, "error").mockImplementation(() => {}),
    vi.spyOn(console, "warn").mockImplementation(() => {}),
  ];
});
afterEach(() => {
  for (const spy of quiet) spy.mockRestore();
});

async function loadRepository() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ssci-fase2-"));
  tempDirs.push(tmp);
  delete pgGlobals.__ssciLocalV3Db;
  delete pgGlobals.__ssciPgBootstrapped;
  delete pgGlobals.__ssciPgBootstrap;
  delete process.env.DATABASE_URL;
  process.chdir(tmp);
  vi.resetModules();
  return import("./repository");
}

afterAll(async () => {
  process.chdir(originalCwd);
  for (const dir of tempDirs) fs.rmSync(dir, { recursive: true, force: true });
});

const ply = (n: number, retrySolved = false): GameReviewPly =>
  ({
    ply: n,
    moveNumber: n,
    color: "w",
    fenBefore: "start",
    fenAfter: "after",
    movePlayedUci: "e2e4",
    movePlayedSan: "e4",
    bestMoveUci: "e2e4",
    bestMoveSan: "e4",
    evalBeforeCp: 0,
    evalAfterCp: 0,
    cpl: 0,
    classification: "best",
    retrySolved,
  }) as GameReviewPly;

function gameInput(studentId: string, opponentName: string): Omit<AnalyzedGameRecord, "id" | "createdAt"> {
  return {
    studentId,
    source: "bot",
    opponentName,
    playerColor: "white",
    result: "win",
    pgn: "1. e4 e5",
    accuracyWhite: 90,
    accuracyBlack: 80,
    playerAccuracy: 90,
    blunderCount: 0,
    mistakeCount: 0,
    inaccuracyCount: 0,
    brilliantCount: 0,
    bestCount: 1,
    plies: [ply(1, true), ply(2)],
  };
}

function student(id: string, classId = "cls-a"): StudentRecord {
  return {
    id,
    username: id,
    name: id,
    age: 10,
    classId,
    xp: 0,
    weeklyXp: 0,
    streak: 0,
    streakFreezeLeft: 0,
    puzzleRating: 600,
    lastActive: "",
    completedLessons: {},
    solvedPuzzleIds: [],
    completedDrillIds: [],
    themeStats: createEmptyThemeStats(),
    assignmentProgress: {},
    earnedBadgeIds: [],
    aiCoachQuotaUsedToday: 0,
    aiCoachDailyLimit: 8,
  };
}

describe("F2-2 AI quota reuses a workspace payload already read", () => {
  it("honours a caller-supplied daily limit without needing another workspace read", async () => {
    const repo = await loadRepository();
    const status = await repo.getAiQuotaStatus("stu-test-1", "2026-12-27", 12);
    expect(status.limit).toBe(12);
    expect(status.remaining).toBe(12);
  });
});

describe("F2-3 vision sessions filter mode and class members in the query", () => {
  it("returns only the requested mode for one student", async () => {
    const repo = await loadRepository();
    await repo.saveVisionSession({
      studentId: "stu-a",
      mode: "coord_sprint",
      durationSec: 30,
      orientation: "white",
      hideLabels: false,
      score: 4,
      attempts: 5,
      accuracyPct: 80,
    });
    await repo.saveVisionSession({
      studentId: "stu-a",
      mode: "fide_san",
      durationSec: 90,
      orientation: "white",
      hideLabels: false,
      score: 3,
      attempts: 3,
      accuracyPct: 100,
    });
    const rows = await repo.listVisionSessions("stu-a", "coord_sprint");
    expect(rows).toHaveLength(1);
    expect(rows[0]?.mode).toBe("coord_sprint");
  });

  it("returns only sessions that belong to the given student ids", async () => {
    const repo = await loadRepository();
    await repo.saveVisionSession({
      studentId: "stu-a",
      mode: "coord_sprint",
      durationSec: 30,
      orientation: "white",
      hideLabels: false,
      score: 4,
      attempts: 5,
      accuracyPct: 80,
    });
    await repo.saveVisionSession({
      studentId: "stu-b",
      mode: "coord_sprint",
      durationSec: 30,
      orientation: "white",
      hideLabels: false,
      score: 2,
      attempts: 4,
      accuracyPct: 50,
    });
    const rows = await repo.listVisionSessionsForStudents(["stu-a"], "coord_sprint");
    expect(rows.map((row) => row.studentId)).toEqual(["stu-a"]);
  });
});

describe("F2-5 coach radar counts a student's own games, not the school-wide last 100", () => {
  it("still reports a game that is older than 100 newer games from other students", async () => {
    const repo = await loadRepository();
    await repo.saveAnalyzedGame(gameInput("stu-old", "Lama"));
    for (let i = 0; i < 100; i++) {
      await repo.saveAnalyzedGame(gameInput("stu-busy", `Baru ${i}`));
    }
    const radar = await repo.buildCoachRadar([student("stu-old"), student("stu-busy")]);
    const old = radar.find((row) => row.studentId === "stu-old");
    expect(old?.gamesAnalyzed).toBe(1);
  });
});

describe("F2-6 attendance reads are bounded", () => {
  it("omits sessions older than the default 90-day window when no range is given", async () => {
    const repo = await loadRepository();
    const today = todayWibIso();
    const stale = addDaysToIsoDate(today, -120);
    await repo.upsertClassAttendanceBatch({
      classId: "cls-a",
      sessionDate: stale,
      instructorName: "Coach",
      recordedBy: "Admin",
      entries: [{ studentId: "stu-a", status: "present" }],
    });
    await repo.upsertClassAttendanceBatch({
      classId: "cls-a",
      sessionDate: today,
      instructorName: "Coach",
      recordedBy: "Admin",
      entries: [{ studentId: "stu-a", status: "present" }],
    });
    const rows = await repo.listAttendanceRecords();
    expect(rows.map((row) => row.sessionDate)).toEqual([today]);
  });

  it("honours an explicit from/to range, including a single session day", async () => {
    const repo = await loadRepository();
    await repo.upsertClassAttendanceBatch({
      classId: "cls-a",
      sessionDate: "2026-12-01",
      instructorName: "Coach",
      recordedBy: "Admin",
      entries: [{ studentId: "stu-a", status: "present" }],
    });
    await repo.upsertClassAttendanceBatch({
      classId: "cls-a",
      sessionDate: "2026-12-20",
      instructorName: "Coach",
      recordedBy: "Admin",
      entries: [{ studentId: "stu-a", status: "absent" }],
    });
    const rows = await repo.listAttendanceRecords({
      fromDate: "2026-12-20",
      toDate: "2026-12-20",
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.sessionDate).toBe("2026-12-20");
  });

  it("applies the public attendance limit instead of returning every historical row", async () => {
    const repo = await loadRepository();
    for (let i = 0; i < 12; i++) {
      const day = String(i + 1).padStart(2, "0");
      await repo.upsertClassAttendanceBatch({
        classId: "cls-a",
        sessionDate: `2026-12-${day}`,
        instructorName: "Coach",
        recordedBy: "Admin",
        entries: [{ studentId: "stu-a", status: "present" }],
      });
    }
    const rows = await repo.listPublicStudentAttendance("stu-a", 5);
    expect(rows).toHaveLength(5);
  });
});

describe("F2-7 game history summaries omit plies until a game is opened", () => {
  it("lists summaries without ply payloads and loads one full game by id", async () => {
    const repo = await loadRepository();
    const saved = await repo.saveAnalyzedGame(gameInput("stu-a", "Pipo"));
    const summaries = await repo.listGameSummaries("stu-a");
    expect(summaries).toHaveLength(1);
    expect(summaries[0]).not.toHaveProperty("plies");
    expect(summaries[0]?.plyCount).toBe(2);
    expect(summaries[0]?.retriesSolved).toBe(1);

    const full = await repo.getGame(saved.game.id, "stu-a");
    expect(full?.plies).toHaveLength(2);
    expect(fs.existsSync(path.join(process.cwd(), STORE_FILE))).toBe(true);
  });
});
