import { useCallback, useEffect, useRef, useState } from "react";
import { Chess, type Color, type Move, type PieceSymbol } from "chess.js";
import { drainInSlices } from "./main-thread";

/**
 * Runtime tactical equivalence checker: accepts a student move that is not the recorded
 * solution but wins just as much (e.g. 1...Bd6+! next to 1...Bc3+! in pzl-92), so equally
 * good answers are never penalised.
 *
 * The search is a depth-2 alpha-beta with a tactical quiescence, which costs 200 ms to
 * several seconds per position. It is therefore written as a stepping generator and run in
 * slices (`evaluateAlternativeTacticalMoveAsync`) instead of freezing the board.
 */

export interface AlternativeMoveVerdict {
  verdict: "equal_win" | "good_try" | "wrong";
  playedSan?: string;
  playedScoreCp: number;
  expectedScoreCp: number;
  message?: string;
}

export interface AlternativeMoveRequest {
  /** Position the student moved in. */
  fen: string;
  playedUci: string;
  expectedUci: string;
  goalType: "win" | "equality";
}

export type AlternativeMoveGoal = AlternativeMoveRequest["goalType"];

const SEARCH_WINDOW = 200_000;
const FORCED_MATE_SCORE = 99_999;
/** Expected-move scores kept per position; a student rarely tries more than a few puzzles a minute. */
const SCORE_CACHE_LIMIT = 64;

const TACTIC_PIECE_VAL: Record<PieceSymbol, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 20000,
};

function evalPositionCp(chess: Chess, perspective: Color): number {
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
        p.color === perspective ? TACTIC_PIECE_VAL[p.type] : -TACTIC_PIECE_VAL[p.type];
    }
  }
  return score;
}

/**
 * Quiescence (resolve captures, checks and promotions before trusting the material
 * count) as a generator: the recursion is unchanged, but every node `yield`s between its
 * children so a slice boundary can fall between two captures. In capture-heavy positions
 * a single unresolved leaf can otherwise take hundreds of milliseconds.
 */
export function* stepTacticalQuiesce(
  chess: Chess,
  alpha: number,
  beta: number,
  qDepth: number,
  perspective: Color
): Generator<void, number, void> {
  const standPat = evalPositionCp(chess, perspective);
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
    const va = a.captured ? TACTIC_PIECE_VAL[a.captured] : 0;
    const vb = b.captured ? TACTIC_PIECE_VAL[b.captured] : 0;
    return vb - va;
  });

  if (maximizing) {
    let best = standPat;
    for (const m of tacticalMoves.slice(0, 12)) {
      chess.move(m);
      const val = yield* stepTacticalQuiesce(chess, alpha, beta, qDepth - 1, perspective);
      chess.undo();
      if (val > best) best = val;
      if (best > alpha) alpha = best;
      if (alpha >= beta) break;
      yield;
    }
    return best;
  } else {
    let best = standPat;
    for (const m of tacticalMoves.slice(0, 12)) {
      chess.move(m);
      const val = yield* stepTacticalQuiesce(chess, alpha, beta, qDepth - 1, perspective);
      chess.undo();
      if (val < best) best = val;
      if (best < beta) beta = best;
      if (alpha >= beta) break;
      yield;
    }
    return best;
  }
}

type LeafSteps = (
  chess: Chess,
  alpha: number,
  beta: number,
  perspective: Color
) => Generator<void, number, void>;

const quiesceLeafSteps: LeafSteps = (chess, alpha, beta, perspective) =>
  stepTacticalQuiesce(chess, alpha, beta, 2, perspective);

/** Static value of a finished position for `perspective`; null while the game goes on. */
function finishedScore(chess: Chess, perspective: Color): number | null {
  if (!chess.isGameOver()) return null;
  return evalPositionCp(chess, perspective);
}

/** Most forcing moves first so alpha-beta prunes as early as possible. */
function orderTacticalMoves(moves: Move[]): Move[] {
  const forcing = (m: Move) =>
    (m.captured ? TACTIC_PIECE_VAL[m.captured] * 2 : 0) +
    (m.san.includes("+") ? 180 : 0) +
    (m.promotion ? 400 : 0);
  return moves.sort((a, b) => forcing(b) - forcing(a));
}

/** Ply below the root: the mover's best answer to the opponent's reply. */
function* stepBestAnswer(
  chess: Chess,
  alpha: number,
  beta: number,
  perspective: Color,
  leaf: LeafSteps
): Generator<void, number, void> {
  const finished = finishedScore(chess, perspective);
  if (finished !== null) return finished;
  let best = -Infinity;
  let answerAlpha = alpha;
  const answerBeta = beta;
  for (const answer of orderTacticalMoves(chess.moves({ verbose: true }))) {
    chess.move(answer);
    const over = finishedScore(chess, perspective);
    const value = over !== null ? over : yield* leaf(chess, answerAlpha, answerBeta, perspective);
    chess.undo();
    if (value > best) best = value;
    if (best > answerAlpha) answerAlpha = best;
    if (answerAlpha >= answerBeta) break;
    yield;
  }
  return best;
}

/**
 * Depth-2 tactical alpha-beta as a generator: the whole tree (including quiescence)
 * `yield`s between children, so `drainInSlices` can spread the work over many short
 * tasks instead of one long one. Windows, cutoffs and game-over checks are those of the
 * recursive form, so the score equals that of an uninterrupted search.
 * `perspective` must be the side that just moved, i.e. the opponent is to move in `chess`.
 * While paused the generator still owns `chess` (moves of the current line are on the
 * board); a search that is not run to completion must simply be dropped, never inspected.
 */
export function* stepTacticalSearch(
  chess: Chess,
  perspective: Color,
  leaf: LeafSteps = quiesceLeafSteps
): Generator<void, number, void> {
  if (chess.turn() === perspective) {
    throw new Error("stepTacticalSearch expects the opponent to be to move.");
  }
  const rootOver = finishedScore(chess, perspective);
  if (rootOver !== null) return rootOver;

  // Root: the opponent picks the reply that hurts the mover most.
  const alpha = -SEARCH_WINDOW;
  let beta = SEARCH_WINDOW;
  let best = Infinity;
  for (const reply of orderTacticalMoves(chess.moves({ verbose: true }))) {
    chess.move(reply);
    const replyValue = yield* stepBestAnswer(chess, alpha, beta, perspective, leaf);
    chess.undo();
    if (replyValue < best) best = replyValue;
    if (best < beta) beta = best;
    if (alpha >= beta) break;
    yield;
  }
  return best;
}

/** The colour that just moved in a position. */
function moverOf(chess: Chess): Color {
  return chess.turn() === "w" ? "b" : "w";
}

function drainSync(search: Generator<void, number, void>): number {
  let step = search.next();
  while (!step.done) step = search.next();
  return step.value;
}

function searchAfterMoveSync(fenAfterMove: string): number {
  const chess = new Chess(fenAfterMove);
  return drainSync(stepTacticalSearch(chess, moverOf(chess)));
}

async function searchAfterMoveSliced(
  fenAfterMove: string,
  signal?: AbortSignal
): Promise<number | null> {
  const chess = new Chess(fenAfterMove);
  return drainInSlices(stepTacticalSearch(chess, moverOf(chess)), { signal });
}

interface PlayedMove {
  san: string;
  fenAfter: string;
  checkmate: boolean;
}

/** Applies `uci` on a fresh board; null when the FEN or the move is not legal. */
function playUci(fen: string, uci: string): PlayedMove | null {
  if (uci.length < 4) return null;
  try {
    const chess = new Chess(fen);
    const move = chess.move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      promotion: (uci[4] as PieceSymbol | undefined) ?? undefined,
    });
    return move ? { san: move.san, fenAfter: chess.fen(), checkmate: chess.isCheckmate() } : null;
  } catch {
    return null;
  }
}

/**
 * The verdict ladder for a move that is not the recorded solution. `playedScoreCp` and
 * `expectedScoreCp` are from the mover's point of view.
 */
export function decideAlternativeVerdict(input: {
  goalType: AlternativeMoveGoal;
  baseEval: number;
  expectedScoreCp: number;
  playedScoreCp: number;
  playedSan: string;
}): AlternativeMoveVerdict {
  const { goalType, baseEval, expectedScoreCp, playedScoreCp, playedSan } = input;

  if (goalType === "equality") {
    if (playedScoreCp >= expectedScoreCp - 30 && playedScoreCp >= -80) {
      return {
        verdict: "equal_win",
        playedSan,
        playedScoreCp,
        expectedScoreCp,
        message: `Bagus sekali! ${playedSan} sama-sama menyelamatkan posisi dengan kuat!`,
      };
    }
    return { verdict: "wrong", playedSan, playedScoreCp, expectedScoreCp };
  }

  // Immediate or forced checkmate at depth
  if (playedScoreCp >= 90000) {
    return {
      verdict: "equal_win",
      playedSan,
      playedScoreCp,
      expectedScoreCp,
      message: `Brilian! ${playedSan} langsung memaksa Skakmat!`,
    };
  }

  // Equally winning tactical capture / gain (e.g., both win the Queen +900)
  const minWinningTarget = Math.max(baseEval + 180, expectedScoreCp - 30);
  if (expectedScoreCp < 90000 && playedScoreCp >= minWinningTarget) {
    return {
      verdict: "equal_win",
      playedSan,
      playedScoreCp,
      expectedScoreCp,
      message: `Cerdas! ${playedSan} sama-sama memenangkan keunggulan besar di papan!`,
    };
  }

  // Good positive tactic, though a noticeably stronger win/checkmate exists
  if (playedScoreCp >= baseEval + 180 && playedScoreCp >= 120) {
    return {
      verdict: "good_try",
      playedSan,
      playedScoreCp,
      expectedScoreCp,
      message: `Langkah ${playedSan} cukup bagus, tapi ada langkah lain yang jauh lebih mematikan! Coba cari lagi (tanpa penalti).`,
    };
  }

  return { verdict: "wrong", playedSan, playedScoreCp, expectedScoreCp };
}

const FALLBACK_VERDICT: AlternativeMoveVerdict = {
  verdict: "wrong",
  playedScoreCp: 0,
  expectedScoreCp: 0,
};

/**
 * Synchronous form of the equivalence check. A single call blocks for 200 ms to several
 * seconds on complex positions, so interactive views use the sliced async form instead.
 */
export function evaluateAlternativeTacticalMove(
  fen: string,
  playedUci: string,
  expectedUci: string,
  goalType: AlternativeMoveGoal = "win"
): AlternativeMoveVerdict {
  try {
    const base = new Chess(fen);
    const baseEval = evalPositionCp(base, base.turn());
    const expected = playUci(fen, expectedUci);
    if (!expected) {
      return { verdict: "wrong", playedScoreCp: baseEval, expectedScoreCp: baseEval };
    }
    const expectedScoreCp = expected.checkmate
      ? FORCED_MATE_SCORE
      : searchAfterMoveSync(expected.fenAfter);
    const played = playUci(fen, playedUci);
    if (!played) {
      return { verdict: "wrong", playedScoreCp: baseEval, expectedScoreCp };
    }
    const playedScoreCp = played.checkmate
      ? FORCED_MATE_SCORE
      : searchAfterMoveSync(played.fenAfter);
    return decideAlternativeVerdict({
      goalType,
      baseEval,
      expectedScoreCp,
      playedScoreCp,
      playedSan: played.san,
    });
  } catch {
    return FALLBACK_VERDICT;
  }
}

/** Scores one position (the move already applied), or null when aborted. */
export type TacticalScoreSearch = (
  fenAfterMove: string,
  signal?: AbortSignal
) => Promise<number | null>;

export type AlternativeMoveCheck = (
  request: AlternativeMoveRequest,
  signal?: AbortSignal
) => Promise<AlternativeMoveVerdict | null>;

/**
 * Builds a checker on top of `search`. A mating move is scored without searching, and the
 * expected move's score does not depend on what the student played, so it is cached per
 * position: a second attempt only pays for the played move. Resolves null when `signal` aborts.
 */
export function createAlternativeMoveChecker(
  search: TacticalScoreSearch
): AlternativeMoveCheck {
  const scoreCache = new Map<string, number>();
  const score = async (
    move: PlayedMove,
    signal?: AbortSignal
  ): Promise<number | null> => {
    if (move.checkmate) return FORCED_MATE_SCORE;
    const cached = scoreCache.get(move.fenAfter);
    if (cached !== undefined) return cached;
    const value = await search(move.fenAfter, signal);
    if (value === null) return null;
    if (scoreCache.size >= SCORE_CACHE_LIMIT) scoreCache.clear();
    scoreCache.set(move.fenAfter, value);
    return value;
  };

  return async (request, signal) => {
    try {
      const { fen, playedUci, expectedUci, goalType } = request;
      const base = new Chess(fen);
      const baseEval = evalPositionCp(base, base.turn());
      const expected = playUci(fen, expectedUci);
      if (!expected) {
        return { verdict: "wrong", playedScoreCp: baseEval, expectedScoreCp: baseEval };
      }
      const expectedScoreCp = await score(expected, signal);
      if (expectedScoreCp === null) return null;
      const played = playUci(fen, playedUci);
      if (!played) {
        return { verdict: "wrong", playedScoreCp: baseEval, expectedScoreCp };
      }
      const playedScoreCp = await score(played, signal);
      if (playedScoreCp === null) return null;
      return decideAlternativeVerdict({
        goalType,
        baseEval,
        expectedScoreCp,
        playedScoreCp,
        playedSan: played.san,
      });
    } catch {
      return FALLBACK_VERDICT;
    }
  };
}

/** Same verdict as `evaluateAlternativeTacticalMove`, computed in slices off the hot path. */
export const evaluateAlternativeTacticalMoveAsync: AlternativeMoveCheck =
  createAlternativeMoveChecker(searchAfterMoveSliced);

/** Shown while a check has been running long enough for the lock on the board to be noticed. */
export const ALTERNATIVE_MOVE_PENDING_TEXT = "Pipo sedang memeriksa langkahmu…";

export interface AlternativeMoveCheckBinding {
  /** A verdict is being computed; the board must stay locked. */
  checking: boolean;
  /** True once `checking` has lasted longer than `slowAfterMs`. */
  slow: boolean;
  /**
   * Starts a check and cancels any previous one. `onVerdict` is skipped when this check is
   * superseded by a newer one, cancelled, or the component has unmounted.
   */
  evaluate: (
    request: AlternativeMoveRequest,
    onVerdict: (verdict: AlternativeMoveVerdict) => void
  ) => void;
  /** Drops the pending verdict: call whenever the position is reset or left. */
  cancel: () => void;
}

/**
 * Binds the sliced equivalence check to a view. Guards against the two async races: the
 * student moves again before the verdict arrives (previous check cancelled), and the view
 * unmounts (search aborted, no callback and no state update afterwards).
 */
export function useAlternativeMoveCheck(slowAfterMs = 300): AlternativeMoveCheckBinding {
  const [checking, setChecking] = useState(false);
  const [slow, setSlow] = useState(false);
  const tokenRef = useRef(0);
  const controllerRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      // Unmount: invalidate the pending token and stop the search within one slice.
      mountedRef.current = false;
      tokenRef.current += 1;
      controllerRef.current?.abort();
    };
  }, []);

  const cancel = useCallback(() => {
    tokenRef.current += 1;
    controllerRef.current?.abort();
    controllerRef.current = null;
    setChecking(false);
    setSlow(false);
  }, []);

  const evaluate = useCallback(
    (request: AlternativeMoveRequest, onVerdict: (verdict: AlternativeMoveVerdict) => void) => {
      controllerRef.current?.abort();
      const controller = new AbortController();
      controllerRef.current = controller;
      const token = ++tokenRef.current;
      setChecking(true);
      void evaluateAlternativeTacticalMoveAsync(request, controller.signal).then((verdict) => {
        if (token !== tokenRef.current || !mountedRef.current || verdict === null) return;
        controllerRef.current = null;
        setChecking(false);
        onVerdict(verdict);
      });
    },
    []
  );

  useEffect(() => {
    if (!checking) {
      setSlow(false);
      return;
    }
    const id = setTimeout(() => setSlow(true), slowAfterMs);
    return () => clearTimeout(id);
  }, [checking, slowAfterMs]);

  return { checking, slow, evaluate, cancel };
}
