import { Chess, type Color, type Move, type PieceSymbol } from "chess.js";
import { describe, expect, it, vi } from "vitest";
import { SEED_PUZZLES } from "@/data/curriculum";
import {
  ALTERNATIVE_MOVE_PENDING_TEXT,
  createAlternativeMoveChecker,
  decideAlternativeVerdict,
  evaluateAlternativeTacticalMove,
  evaluateAlternativeTacticalMoveAsync,
  stepTacticalQuiesce,
  stepTacticalSearch,
  type AlternativeMoveRequest,
  type AlternativeMoveVerdict,
} from "./alternative-move";

// ---------------------------------------------------------------------------
// Golden master: the recursive alpha-beta that `evaluateAlternativeTacticalMove`
// used before the search was made sliceable. It is frozen here on purpose; the
// tests below prove the production search still returns exactly what it returned.
// ---------------------------------------------------------------------------

const REF_PIECE_VAL: Record<PieceSymbol, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 20000,
};

function refEvalPositionCp(chess: Chess, perspective: Color): number {
  if (chess.isCheckmate()) {
    return chess.turn() === perspective ? -99999 : 99999;
  }
  if (chess.isStalemate() || chess.isDraw()) {
    return 0;
  }
  let score = 0;
  for (const row of chess.board()) {
    for (const p of row) {
      if (!p) continue;
      score +=
        p.color === perspective ? REF_PIECE_VAL[p.type] : -REF_PIECE_VAL[p.type];
    }
  }
  return score;
}

function refTacticalQuiesce(
  chess: Chess,
  alpha: number,
  beta: number,
  qDepth: number,
  perspective: Color
): number {
  const standPat = refEvalPositionCp(chess, perspective);
  const maximizing = chess.turn() === perspective;
  if (qDepth <= 0 || chess.isGameOver()) return standPat;

  if (maximizing) {
    if (standPat >= beta) return beta;
    if (standPat > alpha) alpha = standPat;
  } else {
    if (standPat <= alpha) return alpha;
    if (standPat < beta) beta = standPat;
  }

  const tacticalMoves = chess
    .moves({ verbose: true })
    .filter((m) => Boolean(m.captured) || m.san.includes("+") || Boolean(m.promotion));
  if (tacticalMoves.length === 0) return standPat;

  tacticalMoves.sort((a, b) => {
    const va = a.captured ? REF_PIECE_VAL[a.captured] : 0;
    const vb = b.captured ? REF_PIECE_VAL[b.captured] : 0;
    return vb - va;
  });

  if (maximizing) {
    let best = standPat;
    for (const m of tacticalMoves.slice(0, 12)) {
      chess.move(m);
      const val = refTacticalQuiesce(chess, alpha, beta, qDepth - 1, perspective);
      chess.undo();
      if (val > best) best = val;
      if (best > alpha) alpha = best;
      if (alpha >= beta) break;
    }
    return best;
  } else {
    let best = standPat;
    for (const m of tacticalMoves.slice(0, 12)) {
      chess.move(m);
      const val = refTacticalQuiesce(chess, alpha, beta, qDepth - 1, perspective);
      chess.undo();
      if (val < best) best = val;
      if (best < beta) beta = best;
      if (alpha >= beta) break;
    }
    return best;
  }
}

type LeafEvaluator = (chess: Chess, alpha: number, beta: number, perspective: Color) => number;

const refQuiesceLeaf: LeafEvaluator = (chess, alpha, beta, perspective) =>
  refTacticalQuiesce(chess, alpha, beta, 2, perspective);

function refTacticalAlphaBeta(
  chess: Chess,
  depth: number,
  alpha: number,
  beta: number,
  perspective: Color,
  leaf: LeafEvaluator = refQuiesceLeaf
): number {
  if (chess.isGameOver()) return refEvalPositionCp(chess, perspective);
  if (depth <= 0) {
    return leaf(chess, alpha, beta, perspective);
  }

  const moves = chess.moves({ verbose: true });
  moves.sort((a, b) => {
    const scoreA =
      (a.captured ? REF_PIECE_VAL[a.captured] * 2 : 0) +
      (a.san.includes("+") ? 180 : 0) +
      (a.promotion ? 400 : 0);
    const scoreB =
      (b.captured ? REF_PIECE_VAL[b.captured] * 2 : 0) +
      (b.san.includes("+") ? 180 : 0) +
      (b.promotion ? 400 : 0);
    return scoreB - scoreA;
  });

  const maximizing = chess.turn() === perspective;
  if (maximizing) {
    let best = -Infinity;
    for (const m of moves) {
      chess.move(m);
      const val = refTacticalAlphaBeta(chess, depth - 1, alpha, beta, perspective, leaf);
      chess.undo();
      if (val > best) best = val;
      if (best > alpha) alpha = best;
      if (alpha >= beta) break;
    }
    return best;
  } else {
    let best = Infinity;
    for (const m of moves) {
      chess.move(m);
      const val = refTacticalAlphaBeta(chess, depth - 1, alpha, beta, perspective, leaf);
      chess.undo();
      if (val < best) best = val;
      if (best < beta) beta = best;
      if (alpha >= beta) break;
    }
    return best;
  }
}

function refApplyUciSafe(chess: Chess, uci: string): Move | null {
  if (uci.length < 4) return null;
  try {
    return chess.move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      promotion: (uci[4] as PieceSymbol | undefined) ?? undefined,
    });
  } catch {
    return null;
  }
}

function refEvaluate(
  fen: string,
  playedUci: string,
  expectedUci: string,
  goalType: "win" | "equality" = "win"
): AlternativeMoveVerdict {
  try {
    const baseChess = new Chess(fen);
    const perspective = baseChess.turn();
    const baseEval = refEvalPositionCp(baseChess, perspective);

    const expectedChess = new Chess(fen);
    const expectedApplied = refApplyUciSafe(expectedChess, expectedUci);
    if (!expectedApplied) {
      return { verdict: "wrong", playedScoreCp: baseEval, expectedScoreCp: baseEval };
    }
    const expectedScoreCp = expectedChess.isCheckmate()
      ? 99999
      : refTacticalAlphaBeta(expectedChess, 2, -200000, 200000, perspective);

    const playedChess = new Chess(fen);
    const playedApplied = refApplyUciSafe(playedChess, playedUci);
    if (!playedApplied) {
      return { verdict: "wrong", playedScoreCp: baseEval, expectedScoreCp };
    }
    const playedScoreCp = playedChess.isCheckmate()
      ? 99999
      : refTacticalAlphaBeta(playedChess, 2, -200000, 200000, perspective);

    if (goalType === "equality") {
      if (playedScoreCp >= expectedScoreCp - 30 && playedScoreCp >= -80) {
        return {
          verdict: "equal_win",
          playedSan: playedApplied.san,
          playedScoreCp,
          expectedScoreCp,
          message: `Bagus sekali! ${playedApplied.san} sama-sama menyelamatkan posisi dengan kuat!`,
        };
      }
      return {
        verdict: "wrong",
        playedSan: playedApplied.san,
        playedScoreCp,
        expectedScoreCp,
      };
    }

    if (playedScoreCp >= 90000) {
      return {
        verdict: "equal_win",
        playedSan: playedApplied.san,
        playedScoreCp,
        expectedScoreCp,
        message: `Brilian! ${playedApplied.san} langsung memaksa Skakmat!`,
      };
    }

    const minWinningTarget = Math.max(baseEval + 180, expectedScoreCp - 30);
    if (expectedScoreCp < 90000 && playedScoreCp >= minWinningTarget) {
      return {
        verdict: "equal_win",
        playedSan: playedApplied.san,
        playedScoreCp,
        expectedScoreCp,
        message: `Cerdas! ${playedApplied.san} sama-sama memenangkan keunggulan besar di papan!`,
      };
    }

    if (playedScoreCp >= baseEval + 180 && playedScoreCp >= 120) {
      return {
        verdict: "good_try",
        playedSan: playedApplied.san,
        playedScoreCp,
        expectedScoreCp,
        message: `Langkah ${playedApplied.san} cukup bagus, tapi ada langkah lain yang jauh lebih mematikan! Coba cari lagi (tanpa penalti).`,
      };
    }

    return {
      verdict: "wrong",
      playedSan: playedApplied.san,
      playedScoreCp,
      expectedScoreCp,
    };
  } catch {
    return { verdict: "wrong", playedScoreCp: 0, expectedScoreCp: 0 };
  }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function drainSync(search: Generator<void, number, void>): number {
  let step = search.next();
  while (!step.done) step = search.next();
  return step.value;
}

function firstLegalMoveOtherThan(fen: string, excludedUci: string): string | null {
  const other = new Chess(fen)
    .moves({ verbose: true })
    .find((m) => `${m.from}${m.to}${m.promotion ?? ""}` !== excludedUci);
  return other ? `${other.from}${other.to}${other.promotion ?? ""}` : null;
}

/** Deterministic pseudo-random leaf values that include mate-like extremes, to exercise cutoffs. */
function scriptedValue(chess: Chess): number {
  // Keyed on the last move's SAN: cheap to read and deterministic for a given call.
  let hash = 0;
  for (const ch of chess.history().pop() ?? "") hash = (hash * 31 + ch.charCodeAt(0)) | 0;
  const bucket = Math.abs(hash) % 100;
  if (bucket < 8) return 90000 + (Math.abs(hash) % 500);
  if (bucket < 16) return -90000 - (Math.abs(hash) % 500);
  return (Math.abs(hash) % 4001) - 2000;
}

/** The scripted leaf as a stepping generator: one pause per leaf, like the real quiescence leaf. */
function* scriptedLeaf(chess: Chess): Generator<void, number, void> {
  const value = scriptedValue(chess);
  yield;
  return value;
}

function puzzle(id: string) {
  const found = SEED_PUZZLES.find((p) => p.id === id);
  if (!found) throw new Error(`seed puzzle ${id} missing`);
  return found;
}

describe("stepTacticalSearch (two-level alpha-beta made sliceable)", () => {
  it(
    "returns exactly what the recursive search returned, for arbitrary leaf values",
    () => {
      // Every fourth seed puzzle, one alternative legal move each: 30+ middlegames and endgames.
      const cases = SEED_PUZZLES.filter((_, idx) => idx % 4 === 0);
      let compared = 0;
      for (const pz of cases) {
        const played = firstLegalMoveOtherThan(pz.fen, pz.moves[0]);
        // Forced positions (a single legal move) never reach the runtime check.
        if (played === null) continue;
        const post = new Chess(pz.fen);
        post.move({
          from: played.slice(0, 2),
          to: played.slice(2, 4),
          promotion: played[4] as PieceSymbol | undefined,
        });
        const perspective: Color = post.turn() === "w" ? "b" : "w";
        const expected = refTacticalAlphaBeta(post, 2, -200000, 200000, perspective, scriptedValue);
        const actual = drainSync(stepTacticalSearch(post, perspective, scriptedLeaf));
        expect(actual, `${pz.id} after ${played}`).toBe(expected);
        compared += 1;
      }
      expect(compared).toBeGreaterThan(25);
    },
    120_000
  );

  it("quiescence alone returns what the recursive quiescence returned, for either side and window", () => {
    // Both perspectives make every node both a maximizing and a minimizing one; the narrow
    // window straddles most stand-pat values so fail-high and fail-low branches both run.
    const windows: Array<[number, number]> = [
      [-200000, 200000],
      [-50, 50],
    ];
    let compared = 0;
    for (const pz of SEED_PUZZLES) {
      for (const perspective of ["w", "b"] as const) {
        for (const [alpha, beta] of windows) {
          const expected = refTacticalQuiesce(new Chess(pz.fen), alpha, beta, 2, perspective);
          const actual = drainSync(stepTacticalQuiesce(new Chess(pz.fen), alpha, beta, 2, perspective));
          expect(actual, `${pz.id} ${perspective} [${alpha},${beta}]`).toBe(expected);
          compared += 1;
        }
      }
    }
    expect(compared).toBe(SEED_PUZZLES.length * 4);
  }, 120_000);

  it("yields between leaves and hands the board back unchanged once finished", () => {
    const pz = puzzle("pzl-11");
    const post = new Chess(pz.fen);
    post.move({ from: "e4", to: "d3" });
    const before = post.fen();
    const search = stepTacticalSearch(post, "w", scriptedLeaf);
    const pauses = [search.next(), search.next(), search.next()];
    expect(pauses.every((p) => p.done === false)).toBe(true);
    const finished = drainSync(search);
    expect(post.fen()).toBe(before);
    expect(finished).toBe(
      refTacticalAlphaBeta(new Chess(before), 2, -200000, 200000, "w", scriptedValue)
    );
  });

  it("refuses a position where the mover is still to move", () => {
    const chess = new Chess();
    expect(() => stepTacticalSearch(chess, "w").next()).toThrow(/opponent/);
  });

  it("scores a finished position statically, without stepping", () => {
    // 1.Qf7 is stalemate: nothing left to search, so the first next() completes the search.
    const chess = new Chess("7k/8/5QK1/8/8/8/8/8 w - - 0 1");
    chess.move({ from: "f6", to: "f7" });
    expect(chess.isStalemate()).toBe(true);
    const search = stepTacticalSearch(chess, "w");
    expect(search.next()).toEqual({ done: true, value: 0 });
  });

  it("scores a reply that ends the game statically and keeps searching the rest", () => {
    // Fool's mate: after 1.f3 e5 2.g4?? Black's Qh4# ends the game on the reply ply, which
    // also narrows the window every later reply is searched with.
    const afterBlunder = new Chess("rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq g3 0 2");
    expect(drainSync(stepTacticalSearch(afterBlunder, "w"))).toBe(-99999);
    expect(drainSync(stepTacticalSearch(afterBlunder, "w", scriptedLeaf))).toBe(
      refTacticalAlphaBeta(afterBlunder, 2, -200000, 200000, "w", scriptedValue)
    );
  });
});

describe("evaluateAlternativeTacticalMove (synchronous form)", () => {
  const slow = 120_000;

  it(
    "matches the golden master on curated alternatives, quiet moves and illegal input",
    () => {
      const pzl25 = puzzle("pzl-25");
      const pzl14 = puzzle("pzl-14");
      const pzl140 = puzzle("pzl-140");
      const pzl92 = puzzle("pzl-92");
      const pzl11 = puzzle("pzl-11");
      const cases: Array<[string, string, string, "win" | "equality"]> = [
        [pzl25.fen, "c3b5", "f1b5", "win"],
        [pzl14.fen, "a1g7", "a1a8", "win"],
        [pzl14.fen, "a1a2", "a1a8", "win"],
        [pzl140.fen, "b7c7", "b7b8", "equality"],
        [pzl140.fen, "a2a3", "b7b8", "equality"],
        [pzl92.fen, "e5d6", "e5c3", "win"],
        [pzl11.fen, "e4d3", "e4c6", "win"],
        // Illegal / malformed input must short-circuit to "wrong" exactly like before.
        [pzl25.fen, "a1a1", "f1b5", "win"],
        [pzl25.fen, "e1g1", "f1b5", "win"],
        [pzl25.fen, "c3b5", "a1a1", "win"],
        ["not a fen", "c3b5", "f1b5", "win"],
      ];
      for (const [fen, played, expected, goalType] of cases) {
        expect(
          evaluateAlternativeTacticalMove(fen, played, expected, goalType),
          `${played} vs ${expected}`
        ).toEqual(refEvaluate(fen, played, expected, goalType));
      }
    },
    slow
  );

  it("keeps the verdicts the views relied on before the refactor", () => {
    // pzl-92: 1...Bd6+! wins the queen just like the recorded 1...Bc3+!.
    const pzl92 = evaluateAlternativeTacticalMove(puzzle("pzl-92").fen, "e5d6", "e5c3", "win");
    expect(pzl92.verdict).toBe("equal_win");
    expect(pzl92.message).toBe("Cerdas! Bd6+ sama-sama memenangkan keunggulan besar di papan!");

    // pzl-14: any other mate is "Brilian".
    const mate = evaluateAlternativeTacticalMove(puzzle("pzl-14").fen, "a1g7", "a1a8", "win");
    expect(mate.verdict).toBe("equal_win");
    expect(mate.message).toBe("Brilian! Qg7# langsung memaksa Skakmat!");

    // pzl-25: Nxb5 is only a good try for the search (the puzzle lists it in acceptedAltMoves).
    const goodTry = evaluateAlternativeTacticalMove(puzzle("pzl-25").fen, "c3b5", "f1b5", "win");
    expect(goodTry.verdict).toBe("good_try");
    expect(goodTry.message).toMatch(/^Langkah Nxb5 cukup bagus/);
  }, slow);

  it("rejects a quiet move and reports the played SAN", () => {
    const verdict = evaluateAlternativeTacticalMove(puzzle("pzl-25").fen, "a2a3", "f1b5", "win");
    expect(verdict.verdict).not.toBe("equal_win");
    expect(verdict.playedSan).toBe("a3");
  }, slow);
});

describe("decideAlternativeVerdict", () => {
  const base = {
    baseEval: 0,
    playedSan: "Nxb5",
  };

  it("equality goal: close enough to the expected save is accepted", () => {
    expect(
      decideAlternativeVerdict({ ...base, goalType: "equality", expectedScoreCp: -20, playedScoreCp: -40 })
    ).toMatchObject({ verdict: "equal_win", playedSan: "Nxb5", playedScoreCp: -40, expectedScoreCp: -20 });
    expect(
      decideAlternativeVerdict({ ...base, goalType: "equality", expectedScoreCp: -20, playedScoreCp: -60 })
    ).toMatchObject({ verdict: "wrong" });
    // Within the margin but still clearly lost.
    expect(
      decideAlternativeVerdict({ ...base, goalType: "equality", expectedScoreCp: -20, playedScoreCp: -79 })
    ).toMatchObject({ verdict: "wrong" });
  });

  it("win goal: a forced mate is accepted whatever the expected move scores", () => {
    expect(
      decideAlternativeVerdict({ ...base, goalType: "win", expectedScoreCp: 99999, playedScoreCp: 90000 })
    ).toMatchObject({ verdict: "equal_win" });
  });

  it("win goal: an equally large gain is accepted unless the expected move mates", () => {
    expect(
      decideAlternativeVerdict({ ...base, goalType: "win", expectedScoreCp: 600, playedScoreCp: 570 })
    ).toMatchObject({ verdict: "equal_win" });
    // Just outside the margin it falls through to the good-try rung.
    expect(
      decideAlternativeVerdict({ ...base, goalType: "win", expectedScoreCp: 600, playedScoreCp: 569 })
    ).toMatchObject({ verdict: "good_try" });
    // Expected move is mate: only another mate counts (handled above), a big gain is not enough.
    expect(
      decideAlternativeVerdict({ ...base, goalType: "win", expectedScoreCp: 99999, playedScoreCp: 5000 })
    ).toMatchObject({ verdict: "good_try" });
  });

  it("win goal: a clear gain that falls short is a penalty-free good try", () => {
    expect(
      decideAlternativeVerdict({ ...base, goalType: "win", expectedScoreCp: 900, playedScoreCp: 200 })
    ).toMatchObject({ verdict: "good_try" });
    // Below +1.2 it is not a good try even if it gains 1.8 over the start.
    expect(
      decideAlternativeVerdict({ ...base, baseEval: -400, goalType: "win", expectedScoreCp: 900, playedScoreCp: -200 })
    ).toMatchObject({ verdict: "wrong" });
  });

  it("win goal: anything else is wrong", () => {
    expect(
      decideAlternativeVerdict({ ...base, goalType: "win", expectedScoreCp: 900, playedScoreCp: 100 })
    ).toMatchObject({ verdict: "wrong", playedSan: "Nxb5" });
  });
});

describe("createAlternativeMoveChecker", () => {
  const pzl25 = puzzle("pzl-25");
  const request: AlternativeMoveRequest = {
    fen: pzl25.fen,
    playedUci: "c3b5",
    expectedUci: "f1b5",
    goalType: "win",
  };

  /** A search stub: records every position it is asked about and answers from `answers`. */
  function fakeSearch() {
    const asked: string[] = [];
    const search = vi.fn(async (fenAfter: string) => {
      asked.push(fenAfter);
      return fenAfter.length; // any deterministic number; the checker must not interpret it
    });
    return { search, asked };
  }

  it("asks for the expected position first, then the played one", async () => {
    const { search } = fakeSearch();
    const check = createAlternativeMoveChecker(search);
    const verdict = await check(request);
    expect(search).toHaveBeenCalledTimes(2);
    expect(search.mock.calls[0][0]).not.toBe(search.mock.calls[1][0]);
    expect(verdict).toMatchObject({ verdict: expect.any(String), playedSan: "Nxb5" });
  });

  it("reuses the expected-move score for later attempts on the same position", async () => {
    const { search } = fakeSearch();
    const check = createAlternativeMoveChecker(search);
    await check(request);
    await check({ ...request, playedUci: "a2a3" });
    // expected once, two different played moves.
    expect(search).toHaveBeenCalledTimes(3);
  });

  it("does not search at all when the expected move is illegal", async () => {
    const { search } = fakeSearch();
    const check = createAlternativeMoveChecker(search);
    const verdict = await check({ ...request, expectedUci: "a1a1" });
    expect(search).not.toHaveBeenCalled();
    expect(verdict).toMatchObject({ verdict: "wrong" });
  });

  it("searches only the expected move when the played move is illegal", async () => {
    const { search } = fakeSearch();
    const check = createAlternativeMoveChecker(search);
    const verdict = await check({ ...request, playedUci: "e1g1" });
    expect(search).toHaveBeenCalledTimes(1);
    expect(verdict).toMatchObject({ verdict: "wrong" });
  });

  it("never searches a mating move (scored as forced mate directly)", async () => {
    const { search } = fakeSearch();
    const check = createAlternativeMoveChecker(search);
    const verdict = await check({
      fen: puzzle("pzl-14").fen,
      playedUci: "a1g7",
      expectedUci: "a1a8",
      goalType: "win",
    });
    expect(search).not.toHaveBeenCalled();
    expect(verdict).toMatchObject({ verdict: "equal_win", playedScoreCp: 99999 });
  });

  it("returns null without a verdict when the search is aborted", async () => {
    const search = vi.fn(async () => null);
    const check = createAlternativeMoveChecker(search);
    expect(await check(request)).toBeNull();
  });

  it("forwards the abort signal to the search", async () => {
    const search = vi.fn(async (fenAfterMove: string, signal?: AbortSignal) => {
      expect(fenAfterMove.length).toBeGreaterThan(0);
      expect(signal).toBeInstanceOf(AbortSignal);
      return 0;
    });
    const check = createAlternativeMoveChecker(search);
    const controller = new AbortController();
    await check(request, controller.signal);
    expect(search.mock.calls[0]?.[1]).toBe(controller.signal);
  });

  it("turns an unexpected failure into the same fallback verdict as before", async () => {
    const check = createAlternativeMoveChecker(async () => {
      throw new Error("boom");
    });
    expect(await check(request)).toEqual({ verdict: "wrong", playedScoreCp: 0, expectedScoreCp: 0 });
  });
});

describe("evaluateAlternativeTacticalMoveAsync", () => {
  it("resolves the same verdict as the synchronous search", async () => {
    const pzl92 = puzzle("pzl-92");
    const request: AlternativeMoveRequest = {
      fen: pzl92.fen,
      playedUci: "e5d6",
      expectedUci: "e5c3",
      goalType: "win",
    };
    const verdict = await evaluateAlternativeTacticalMoveAsync(request);
    expect(verdict).toEqual(evaluateAlternativeTacticalMove(pzl92.fen, "e5d6", "e5c3", "win"));
    expect(verdict).toMatchObject({ verdict: "equal_win", playedSan: "Bd6+" });
  }, 120_000);

  it("resolves null when aborted before any work", async () => {
    const controller = new AbortController();
    controller.abort();
    const pzl = puzzle("pzl-11");
    const verdict = await evaluateAlternativeTacticalMoveAsync(
      { fen: pzl.fen, playedUci: "e4d3", expectedUci: "e4c6", goalType: "win" },
      controller.signal
    );
    expect(verdict).toBeNull();
  });

  it("resolves null when aborted while the search is running", async () => {
    const controller = new AbortController();
    // A position no earlier test scored, so both moves still need a real search.
    const pzl = puzzle("pzl-11");
    const pending = evaluateAlternativeTacticalMoveAsync(
      { fen: pzl.fen, playedUci: "e4c6", expectedUci: "e4d3", goalType: "win" },
      controller.signal
    );
    // Let the first slice start, then unmount.
    await new Promise((r) => setTimeout(r, 0));
    controller.abort();
    expect(await pending).toBeNull();
  }, 120_000);

  it("exposes an Indonesian pending text", () => {
    expect(ALTERNATIVE_MOVE_PENDING_TEXT).toMatch(/\S/);
  });
});
