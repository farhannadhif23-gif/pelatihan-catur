import { describe, expect, it } from "vitest";
import { addDaysToIsoDate, todayWibIso } from "@/lib/security";
import {
  ATTENDANCE_DEFAULT_LOOKBACK_DAYS,
  defaultAttendanceDateRange,
} from "@/lib/attendance-range";
import { paginateRows, TABLE_PAGE_SIZE } from "@/lib/table-page";
import {
  landingCanvasDpr,
  landingLoopTailMs,
  shouldDeferLanding3d,
} from "@/lib/landing-perf";
import { summarizeGame, type AnalyzedGameSummary } from "@/lib/game-summary";
import { createRollingChess } from "@/lib/rolling-chess";
import { needsSacrificeCheck } from "@/lib/game-analyzer";
import type { AnalyzedGameRecord, GameReviewPly } from "@/types/ssci";

describe("defaultAttendanceDateRange (F2-6)", () => {
  it("covers the last 90 WIB days inclusive of today", () => {
    const today = "2026-12-27";
    const range = defaultAttendanceDateRange(today);
    expect(range.toDate).toBe(today);
    expect(range.fromDate).toBe(addDaysToIsoDate(today, -(ATTENDANCE_DEFAULT_LOOKBACK_DAYS - 1)));
    expect(ATTENDANCE_DEFAULT_LOOKBACK_DAYS).toBe(90);
  });
});

describe("paginateRows (F2-25)", () => {
  it("returns at most 50 rows for the requested page", () => {
    const rows = Array.from({ length: 120 }, (_, i) => i);
    expect(TABLE_PAGE_SIZE).toBe(50);
    expect(paginateRows(rows, 1)).toEqual(rows.slice(0, 50));
    expect(paginateRows(rows, 2)).toEqual(rows.slice(50, 100));
    expect(paginateRows(rows, 3)).toEqual(rows.slice(100, 120));
  });
});

describe("landing perf helpers (F2-22/F2-23)", () => {
  it("caps canvas DPR at 1.5 on desktop and 1.25 on a phone", () => {
    expect(landingCanvasDpr(3, false, false)).toBe(1.5);
    expect(landingCanvasDpr(3, true, false)).toBe(1.25);
    expect(landingCanvasDpr(1, false, false)).toBe(1);
    expect(landingCanvasDpr(3, false, true)).toBe(1);
  });

  it("shortens the post-interaction loop tail to about 400 ms", () => {
    expect(landingLoopTailMs(false)).toBe(400);
    expect(landingLoopTailMs(true)).toBe(0);
  });

  it("defers 3D assets when the visitor asked to save data", () => {
    expect(shouldDeferLanding3d({ saveData: true, stageNearViewport: false })).toBe(true);
    expect(shouldDeferLanding3d({ saveData: true, stageNearViewport: true })).toBe(false);
    expect(shouldDeferLanding3d({ saveData: false, stageNearViewport: false })).toBe(true);
    expect(shouldDeferLanding3d({ saveData: false, stageNearViewport: true })).toBe(false);
  });
});

describe("summarizeGame (F2-7)", () => {
  it("drops plies and keeps the counts the history list needs", () => {
    const ply = { ply: 1, retrySolved: true } as GameReviewPly;
    const game = {
      id: "game-1",
      studentId: "stu-1",
      source: "bot",
      opponentName: "Pipo",
      playerColor: "white",
      result: "win",
      pgn: "1. e4 e5",
      accuracyWhite: 90,
      accuracyBlack: 80,
      playerAccuracy: 90,
      blunderCount: 1,
      mistakeCount: 0,
      inaccuracyCount: 0,
      brilliantCount: 0,
      bestCount: 1,
      plies: [ply, { ply: 2, retrySolved: false } as GameReviewPly],
      createdAt: "2026-12-27T00:00:00.000Z",
    } as AnalyzedGameRecord;

    const summary: AnalyzedGameSummary = summarizeGame(game);
    expect(summary).not.toHaveProperty("plies");
    expect(summary.plyCount).toBe(2);
    expect(summary.retriesSolved).toBe(1);
    expect(summary.pgn).toBe(game.pgn);
  });
});

describe("createRollingChess (F2-27)", () => {
  it("replays only the newest SAN instead of the whole history", () => {
    const rolling = createRollingChess("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1");
    rolling.sync(["e4"]);
    rolling.sync(["e4", "e5"]);
    expect(rolling.chess.fen()).toContain("4p3");
    rolling.sync(["e4"]);
    expect(rolling.chess.turn()).toBe("b");
    expect(rolling.appliedCount).toBe(1);
  });
});

describe("needsSacrificeCheck (F2-10)", () => {
  it("skips the capture scan unless the ply could still be classified brilliant", () => {
    expect(
      needsSacrificeCheck({
        cpl: 80,
        isBestMove: false,
        evalBeforeForMover: 40,
        evalAfterForMover: 20,
      })
    ).toBe(false);
    expect(
      needsSacrificeCheck({
        cpl: 8,
        isBestMove: true,
        evalBeforeForMover: 40,
        evalAfterForMover: 180,
      })
    ).toBe(true);
  });
});

describe("todayWibIso still available for attendance defaults", () => {
  it("returns an ISO calendar day", () => {
    expect(todayWibIso()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
