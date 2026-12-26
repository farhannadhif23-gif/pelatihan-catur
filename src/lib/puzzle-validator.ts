import { Chess, type Color, type PieceSymbol } from "chess.js";
import { findBestMove, PIECE_NAME_ID } from "./chess-engine";

export interface FideCheckItem {
  id: string;
  label: string;
  passed: boolean;
  detail?: string;
}

export interface FideValidationResult {
  valid: boolean;
  sideToMove: Color;
  checks: FideCheckItem[];
  errors: string[];
  sanMoves: string[];
  finalFen: string | null;
  endsInCheckmate: boolean;
}

export interface TacticalVerificationResult {
  verified: boolean;
  status: "pass" | "warning" | "fail";
  evalAfterCp: number; // from solver's perspective
  deltaCp?: number; // gain vs start / vs Stockfish best move
  isCheckmate: boolean;
  message: string;
  alternativeWarning?: string;
}

export interface StockfishPuzzleInputs {
  evalBeforeBestWhiteCp: number;
  bestMove1Uci: string;
  evalAfterMove1WhiteCp: number;
  oppRefutationUci?: string;
  evalFinalWhiteCp: number;
}

/**
 * Layer 1: Strict FIDE rule validator using chess.js as single source of truth.
 * Checks: valid FEN, exactly 1 White King & 1 Black King, no pawns on rank 1 or 8,
 * non-moving side NOT currently in check, and >=1 legal sequential solution moves.
 */
export function validatePuzzleFide(
  fen: string,
  solutionMoves: string[]
): FideValidationResult {
  const checks: FideCheckItem[] = [];
  const errors: string[] = [];

  const parts = fen.trim().split(/\s+/);
  const placement = parts[0] ?? "";
  const sideToMove: Color = parts[1] === "b" ? "b" : "w";
  const ranks = placement.split("/");

  // 1. Check exact king counts from FEN placement
  let whiteKings = 0;
  let blackKings = 0;
  let pawnsOnEdge = false;

  if (ranks.length === 8) {
    ranks.forEach((rankStr, rIdx) => {
      for (const ch of rankStr) {
        if (ch === "K") whiteKings++;
        if (ch === "k") blackKings++;
        if ((rIdx === 0 || rIdx === 7) && (ch === "P" || ch === "p")) {
          pawnsOnEdge = true;
        }
      }
    });
  }

  const kingsOk = whiteKings === 1 && blackKings === 1;
  checks.push({
    id: "kings",
    label: "Tepat 1 Raja Putih & 1 Raja Hitam",
    passed: kingsOk,
    detail: kingsOk
      ? undefined
      : `Ditemukan ${whiteKings} Raja Putih dan ${blackKings} Raja Hitam.`,
  });
  if (!kingsOk) {
    errors.push(
      `Posisi tidak valid: wajib tepat 1 Raja Putih dan 1 Raja Hitam (saat ini: ${whiteKings} Putih, ${blackKings} Hitam).`
    );
  }

  const pawnsOk = ranks.length === 8 && !pawnsOnEdge;
  checks.push({
    id: "pawns",
    label: "Tidak ada Pion di baris 1 atau baris 8",
    passed: pawnsOk,
    detail: pawnsOk
      ? undefined
      : "Terdapat Pion di baris 1 atau baris 8 (melanggar aturan FIDE).",
  });
  if (!pawnsOk) {
    errors.push("Posisi tidak valid: tidak boleh ada Pion di baris 1 atau baris 8.");
  }

  // 2. Check chess.js FEN load & non-moving side NOT in check
  let chess: Chess | null = null;
  let fenLoadOk = false;
  let opponentNotInCheck = false;

  try {
    chess = new Chess(fen.trim());
    fenLoadOk = true;
    // Flip turn on a cloned FEN to check if the non-moving side's king is attacked
    const oppTurn: Color = sideToMove === "w" ? "b" : "w";
    const oppFenParts = chess.fen().split(" ");
    oppFenParts[1] = oppTurn;
    oppFenParts[3] = "-"; // clear en-passant when flipping turn for check test
    try {
      const oppChess = new Chess(oppFenParts.join(" "));
      opponentNotInCheck = !oppChess.inCheck();
    } catch {
      opponentNotInCheck = false;
    }
  } catch (err) {
    fenLoadOk = false;
    errors.push(
      `Format FEN tidak valid: ${
        err instanceof Error ? err.message : "periksa susunan papan."
      }`
    );
  }

  checks.push({
    id: "legal_start",
    label: "Posisi awal legal (pihak non-giliran tidak sedang terskak)",
    passed: fenLoadOk && opponentNotInCheck,
    detail:
      fenLoadOk && opponentNotInCheck
        ? undefined
        : "Posisi ilegal: pihak lawan sudah dalam kondisi Skak padahal bukan gilirannya melangkah.",
  });
  if (fenLoadOk && !opponentNotInCheck) {
    errors.push(
      "Posisi awal ilegal: Raja lawan sudah sedang terskak saat giliran pihakmu jalan."
    );
  }

  // 3. Validate all sequential solution moves
  const sanMoves: string[] = [];
  let movesOk = false;
  let finalFen: string | null = null;
  let endsInCheckmate = false;

  if (chess && fenLoadOk && kingsOk && pawnsOk && opponentNotInCheck) {
    if (solutionMoves.length === 0) {
      errors.push("Minimal 1 langkah solusi wajib direkam sebelum dipublikasikan.");
    } else {
      let allLegal = true;
      for (let i = 0; i < solutionMoves.length; i++) {
        const uci = solutionMoves[i].trim().toLowerCase();
        try {
          const applied = chess.move({
            from: uci.slice(0, 2),
            to: uci.slice(2, 4),
            promotion: (uci[4] as PieceSymbol | undefined) ?? undefined,
          });
          if (!applied) {
            allLegal = false;
            errors.push(`Langkah solusi #${i + 1} (${uci}) tidak legal.`);
            break;
          }
          sanMoves.push(applied.san);
        } catch {
          allLegal = false;
          errors.push(`Langkah solusi #${i + 1} (${uci}) melanggar aturan catur.`);
          break;
        }
      }
      if (allLegal) {
        movesOk = true;
        finalFen = chess.fen();
        endsInCheckmate = chess.isCheckmate();
      }
    }
  }

  const oddPlyOk = movesOk && solutionMoves.length % 2 === 1;
  checks.push({
    id: "moves",
    label: "Minimal 1 langkah solusi legal & berakhir di giliran siswa (ply ganjil)",
    passed: movesOk,
    detail: movesOk
      ? `${sanMoves.length} langkah legal (${sanMoves.join(" → ")})${
          !oddPlyOk ? " — Catatan: jumlah langkah genap (berakhir di balasan lawan)." : ""
        }`
      : "Rekam minimal 1 langkah solusi legal di papan.",
  });

  const valid = kingsOk && pawnsOk && fenLoadOk && opponentNotInCheck && movesOk;

  return {
    valid,
    sideToMove,
    checks,
    errors,
    sanMoves,
    finalFen,
    endsInCheckmate,
  };
}

/**
 * Pure Stockfish Layer-2 verifier (NEVER overridden by depth-3 negamax!).
 * Checks delta vs Stockfish's best move, opponent's best refutation after move 1,
 * and final winning evaluation.
 */
export function verifyPuzzleWithStockfishData(
  fen: string,
  solutionMoves: string[],
  sf: StockfishPuzzleInputs
): TacticalVerificationResult {
  const fide = validatePuzzleFide(fen, solutionMoves);
  if (!fide.valid || !fide.finalFen) {
    return {
      verified: false,
      status: "fail",
      evalAfterCp: 0,
      isCheckmate: false,
      message: "Loloskan validasi aturan FIDE (Lapis 1) terlebih dahulu.",
    };
  }

  if (fide.endsInCheckmate) {
    return {
      verified: true,
      status: "pass",
      evalAfterCp: 99999,
      isCheckmate: true,
      message: "Terverifikasi Stockfish! Urutan solusi berakhir dengan Skakmat paksa.",
    };
  }

  const sign = fide.sideToMove === "w" ? 1 : -1;
  const bestBefore = sf.evalBeforeBestWhiteCp * sign;
  const afterMove1 = sf.evalAfterMove1WhiteCp * sign;
  const afterFinal = sf.evalFinalWhiteCp * sign;
  const worstAfter = Math.min(afterMove1, afterFinal);

  const clampedBest = Math.max(-1200, Math.min(1200, bestBefore));
  const clampedMove1 = Math.max(-1200, Math.min(1200, afterMove1));
  const cplLossOnMove1 = Math.max(0, Math.round(clampedBest - clampedMove1));

  // Detect true tactical blunder: losing >= 180cp relative to Stockfish best move
  if (cplLossOnMove1 >= 180 || (bestBefore > 50000 && afterMove1 < 1000)) {
    let refNote = "";
    if (sf.oppRefutationUci && sf.oppRefutationUci.length >= 4) {
      try {
        const c = new Chess(fen);
        const m1 = solutionMoves[0];
        c.move({ from: m1.slice(0, 2), to: m1.slice(2, 4), promotion: m1[4] as PieceSymbol | undefined });
        const opp = c.move({
          from: sf.oppRefutationUci.slice(0, 2),
          to: sf.oppRefutationUci.slice(2, 4),
          promotion: sf.oppRefutationUci[4] as PieceSymbol | undefined,
        });
        refNote = ` Lawan bisa membalas ${opp.san}${
          opp.captured ? ` (memakan ${PIECE_NAME_ID[opp.captured]} di ${opp.to})` : ""
        }.`;
      } catch {
        // ignore
      }
    }
    return {
      verified: false,
      status: "fail",
      evalAfterCp: worstAfter,
      deltaCp: -cplLossOnMove1,
      isCheckmate: false,
      message: `Terdeteksi blunder taktis! Langkah pertama turun -${(cplLossOnMove1 / 100).toFixed(
        1
      )} pion dibanding langkah terbaik Stockfish (${sf.bestMove1Uci || "-"}).${refNote}`,
    };
  }

  const oddWarning =
    solutionMoves.length % 2 === 0
      ? " (Catatan: jumlah langkah genap — tambahkan langkah penutup siswa.)"
      : "";

  const altWarning =
    sf.bestMove1Uci &&
    solutionMoves[0].toLowerCase() !== sf.bestMove1Uci.toLowerCase() &&
    cplLossOnMove1 > 45
      ? `Stockfish sedikit lebih menyukai ${sf.bestMove1Uci} (selisih ${(cplLossOnMove1 / 100).toFixed(1)} pion).`
      : undefined;

  if (worstAfter < 150) {
    return {
      verified: false,
      status: "fail",
      evalAfterCp: worstAfter,
      deltaCp: -cplLossOnMove1,
      isCheckmate: false,
      message: `Solusi belum menghasilkan keunggulan jelas (${(worstAfter / 100).toFixed(
        1
      )}, minimal +1.5 atau Skakmat).${oddWarning}`,
      alternativeWarning: altWarning,
    };
  }

  if (altWarning || solutionMoves.length % 2 === 0 || worstAfter < 200) {
    return {
      verified: true,
      status: "warning",
      evalAfterCp: worstAfter,
      deltaCp: -cplLossOnMove1,
      isCheckmate: false,
      message: `Evaluasi pasca-solusi +${(worstAfter / 100).toFixed(1)} (selisih ${(
        cplLossOnMove1 / 100
      ).toFixed(1)} dari best move).${oddWarning}`,
      alternativeWarning: altWarning,
    };
  }

  return {
    verified: true,
    status: "pass",
    evalAfterCp: worstAfter,
    deltaCp: -cplLossOnMove1,
    isCheckmate: false,
    message: `Terverifikasi Stockfish! Langkah terbaik dengan keunggulan +${(
      worstAfter / 100
    ).toFixed(1)} tanpa refutasi lawan.`,
  };
}

/**
 * Synchronous fallback tactical verifier (checks net delta-eval vs static start material
 * + best move1 comparison so already-winning positions can't hide a blunder!).
 */
export function verifyPuzzleTacticsSync(
  fen: string,
  solutionMoves: string[],
  externalEvalWhiteCp?: number | null
): TacticalVerificationResult {
  const fide = validatePuzzleFide(fen, solutionMoves);
  if (!fide.valid || !fide.finalFen) {
    return {
      verified: false,
      status: "fail",
      evalAfterCp: 0,
      isCheckmate: false,
      message: "Loloskan validasi aturan FIDE (Lapis 1) terlebih dahulu.",
    };
  }

  if (fide.endsInCheckmate) {
    return {
      verified: true,
      status: "pass",
      evalAfterCp: 99999,
      isCheckmate: true,
      message: "Terverifikasi! Urutan solusi berakhir dengan Skakmat paksa.",
    };
  }

  const solverSign = fide.sideToMove === "w" ? 1 : -1;

  // If pure external Stockfish eval is provided without full triplet, trust it without depth-3 override!
  if (externalEvalWhiteCp !== null && externalEvalWhiteCp !== undefined) {
    const sfSolver = externalEvalWhiteCp * solverSign;
    if (sfSolver < 150) {
      return {
        verified: false,
        status: "fail",
        evalAfterCp: sfSolver,
        isCheckmate: false,
        message: `Evaluasi Stockfish pasca-solusi hanya ${(sfSolver / 100).toFixed(1)} (minimal +1.5).`,
      };
    }
    return {
      verified: true,
      status: sfSolver >= 200 ? "pass" : "warning",
      evalAfterCp: sfSolver,
      isCheckmate: false,
      message: `Lolos verifikasi Stockfish! Evaluasi +${(sfSolver / 100).toFixed(1)}.`,
    };
  }

  const beforeBest = findBestMove(fen, 3);
  const afterMove1 = new Chess(fen);
  const firstUci = solutionMoves[0];
  afterMove1.move({
    from: firstUci.slice(0, 2),
    to: firstUci.slice(2, 4),
    promotion: (firstUci[4] as PieceSymbol | undefined) ?? undefined,
  });
  const oppReplyBest = findBestMove(afterMove1.fen(), 2);
  const afterFinal = findBestMove(fide.finalFen, 2);

  const evalBestSolver = beforeBest.evalWhiteCp * solverSign;
  const evalMove1Solver = oppReplyBest.evalWhiteCp * solverSign;
  const evalFinalSolver = afterFinal.evalWhiteCp * solverSign;
  const cplLoss = Math.max(
    0,
    Math.max(-1200, Math.min(1200, evalBestSolver)) -
      Math.max(-1200, Math.min(1200, evalMove1Solver))
  );
  const evalSolverCp = Math.min(evalMove1Solver, evalFinalSolver);

  if (cplLoss >= 200 || evalSolverCp < 120) {
    const refutationNote = oppReplyBest.bestMove
      ? ` Lawan dapat membalas ${oppReplyBest.bestMoveSan}${
          oppReplyBest.bestMove.captured
            ? ` (memakan ${PIECE_NAME_ID[oppReplyBest.bestMove.captured]} di ${oppReplyBest.bestMove.to})`
            : ""
        }.`
      : "";
    return {
      verified: false,
      status: "fail",
      evalAfterCp: evalSolverCp,
      deltaCp: -cplLoss,
      isCheckmate: false,
      message: `Terdeteksi blunder/kelemahan taktis (eval ${(evalSolverCp / 100).toFixed(
        1
      )}, turun -${(cplLoss / 100).toFixed(1)} dari ${beforeBest.bestMoveSan}).${refutationNote}`,
    };
  }

  if (evalSolverCp < 200 || solutionMoves.length % 2 === 0) {
    return {
      verified: true,
      status: "warning",
      evalAfterCp: evalSolverCp,
      deltaCp: -cplLoss,
      isCheckmate: false,
      message: `Keunggulan tipis (+${(evalSolverCp / 100).toFixed(1)}). Jalankan Cek Stockfish Depth 12 untuk memastikan.`,
    };
  }

  return {
    verified: true,
    status: "pass",
    evalAfterCp: evalSolverCp,
    deltaCp: -cplLoss,
    isCheckmate: false,
    message: `Lolos verifikasi taktis cepat! Keunggulan +${(evalSolverCp / 100).toFixed(1)}.`,
  };
}

/** Generate helpful Hint 1 text automatically if Coach/Admin didn't write custom hint */
export function buildAutoHint1(fen: string, expectedMoveUci: string): string {
  try {
    const chess = new Chess(fen);
    const fromSq = expectedMoveUci.slice(0, 2);
    const piece = chess.get(fromSq as Parameters<Chess["get"]>[0]);
    if (piece) {
      const side = piece.color === "w" ? "Putih" : "Hitam";
      return `Perhatikan ${PIECE_NAME_ID[piece.type]} ${side} di kotak ${fromSq} — ia memegang kunci taktiknya!`;
    }
  } catch {
    // ignore
  }
  return `Coba perhatikan buah di kotak ${expectedMoveUci.slice(0, 2)}!`;
}

export interface AlternativeMoveVerdict {
  verdict: "equal_win" | "good_try" | "wrong";
  playedSan?: string;
  playedScoreCp: number;
  expectedScoreCp: number;
  message?: string;
}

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

function tacticalQuiesce(
  chess: Chess,
  alpha: number,
  beta: number,
  qDepth: number,
  perspective: Color
): number {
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
      const val = tacticalQuiesce(chess, alpha, beta, qDepth - 1, perspective);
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
      const val = tacticalQuiesce(chess, alpha, beta, qDepth - 1, perspective);
      chess.undo();
      if (val < best) best = val;
      if (best < beta) beta = best;
      if (alpha >= beta) break;
    }
    return best;
  }
}

function tacticalAlphaBeta(
  chess: Chess,
  depth: number,
  alpha: number,
  beta: number,
  perspective: Color
): number {
  if (chess.isGameOver()) return evalPositionCp(chess, perspective);
  if (depth <= 0) {
    return tacticalQuiesce(chess, alpha, beta, 2, perspective);
  }

  const moves = chess.moves({ verbose: true });
  moves.sort((a, b) => {
    const scoreA =
      (a.captured ? TACTIC_PIECE_VAL[a.captured] * 2 : 0) +
      (a.san.includes("+") ? 180 : 0) +
      (a.promotion ? 400 : 0);
    const scoreB =
      (b.captured ? TACTIC_PIECE_VAL[b.captured] * 2 : 0) +
      (b.san.includes("+") ? 180 : 0) +
      (b.promotion ? 400 : 0);
    return scoreB - scoreA;
  });

  const maximizing = chess.turn() === perspective;
  if (maximizing) {
    let best = -Infinity;
    for (const m of moves) {
      chess.move(m);
      const val = tacticalAlphaBeta(chess, depth - 1, alpha, beta, perspective);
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
      const val = tacticalAlphaBeta(chess, depth - 1, alpha, beta, perspective);
      chess.undo();
      if (val < best) best = val;
      if (best < beta) beta = best;
      if (alpha >= beta) break;
    }
    return best;
  }
}

function applyUciSafe(chess: Chess, uci: string) {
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

/**
 * Runtime tactical equivalence checker: prevents penalizing students when they
 * find an alternative move that wins equal or better material / checkmate / stalemate
 * (e.g. 1...Bd6+! winning the Queen on b4 alongside 1...Bc3+! in pzl-92).
 */
export function evaluateAlternativeTacticalMove(
  fen: string,
  playedUci: string,
  expectedUci: string,
  goalType: "win" | "equality" = "win"
): AlternativeMoveVerdict {
  try {
    const baseChess = new Chess(fen);
    const perspective = baseChess.turn();
    const baseEval = evalPositionCp(baseChess, perspective);

    const expectedChess = new Chess(fen);
    const expectedApplied = applyUciSafe(expectedChess, expectedUci);
    if (!expectedApplied) {
      return { verdict: "wrong", playedScoreCp: baseEval, expectedScoreCp: baseEval };
    }
    const expectedScoreCp = expectedChess.isCheckmate()
      ? 99999
      : tacticalAlphaBeta(expectedChess, 2, -200000, 200000, perspective);

    const playedChess = new Chess(fen);
    const playedApplied = applyUciSafe(playedChess, playedUci);
    if (!playedApplied) {
      return { verdict: "wrong", playedScoreCp: baseEval, expectedScoreCp };
    }
    const playedScoreCp = playedChess.isCheckmate()
      ? 99999
      : tacticalAlphaBeta(playedChess, 2, -200000, 200000, perspective);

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

    // Immediate or forced checkmate at depth
    if (playedScoreCp >= 90000) {
      return {
        verdict: "equal_win",
        playedSan: playedApplied.san,
        playedScoreCp,
        expectedScoreCp,
        message: `Brilian! ${playedApplied.san} langsung memaksa Skakmat!`,
      };
    }

    // Equally winning tactical capture / gain (e.g., both win the Queen +900)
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

    // Good positive tactic, though a noticeably stronger win/checkmate exists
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
