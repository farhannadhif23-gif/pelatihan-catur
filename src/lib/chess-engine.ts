import { Chess, type Move, type PieceSymbol } from "chess.js";
import type { BotPersona, MoveAnalysis, MoveClassification } from "@/types/ssci";

const PIECE_VALUES: Record<PieceSymbol, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 20000,
};

export const PIECE_NAME_ID: Record<PieceSymbol, string> = {
  p: "Pion",
  n: "Kuda",
  b: "Gajah",
  r: "Benteng",
  q: "Menteri",
  k: "Raja",
};

// Piece-square tables (from White's perspective, rank 8 down to rank 1)
const PST: Record<PieceSymbol, number[]> = {
  p: [
     0,  0,  0,  0,  0,  0,  0,  0,
    50, 50, 50, 50, 50, 50, 50, 50,
    10, 10, 20, 30, 30, 20, 10, 10,
     5,  5, 10, 25, 25, 10,  5,  5,
     0,  0,  0, 22, 22,  0,  0,  0,
     5, -5,-10,  0,  0,-10, -5,  5,
     5, 10, 10,-20,-20, 10, 10,  5,
     0,  0,  0,  0,  0,  0,  0,  0,
  ],
  n: [
   -50,-40,-30,-30,-30,-30,-40,-50,
   -40,-20,  0,  0,  0,  0,-20,-40,
   -30,  0, 10, 15, 15, 10,  0,-30,
   -30,  5, 15, 20, 20, 15,  5,-30,
   -30,  0, 15, 20, 20, 15,  0,-30,
   -30,  5, 10, 15, 15, 10,  5,-30,
   -40,-20,  0,  5,  5,  0,-20,-40,
   -50,-40,-30,-30,-30,-30,-40,-50,
  ],
  b: [
   -20,-10,-10,-10,-10,-10,-10,-20,
   -10,  0,  0,  0,  0,  0,  0,-10,
   -10,  0,  5, 10, 10,  5,  0,-10,
   -10,  5,  5, 10, 10,  5,  5,-10,
   -10,  0, 10, 10, 10, 10,  0,-10,
   -10, 10, 10, 10, 10, 10, 10,-10,
   -10,  5,  0,  0,  0,  0,  5,-10,
   -20,-10,-10,-10,-10,-10,-10,-20,
  ],
  r: [
     0,  0,  0,  0,  0,  0,  0,  0,
     5, 10, 10, 10, 10, 10, 10,  5,
    -5,  0,  0,  0,  0,  0,  0, -5,
    -5,  0,  0,  0,  0,  0,  0, -5,
    -5,  0,  0,  0,  0,  0,  0, -5,
    -5,  0,  0,  0,  0,  0,  0, -5,
    -5,  0,  0,  0,  0,  0,  0, -5,
     0,  0,  0,  5,  5,  0,  0,  0,
  ],
  q: [
   -20,-10,-10, -5, -5,-10,-10,-20,
   -10,  0,  0,  0,  0,  0,  0,-10,
   -10,  0,  5,  5,  5,  5,  0,-10,
    -5,  0,  5,  5,  5,  5,  0, -5,
     0,  0,  5,  5,  5,  5,  0, -5,
   -10,  5,  5,  5,  5,  5,  0,-10,
   -10,  0,  5,  0,  0,  0,  0,-10,
   -20,-10,-10, -5, -5,-10,-10,-20,
  ],
  k: [
   -30,-40,-40,-50,-50,-40,-40,-30,
   -30,-40,-40,-50,-50,-40,-40,-30,
   -30,-40,-40,-50,-50,-40,-40,-30,
   -30,-40,-40,-50,-50,-40,-40,-30,
   -20,-30,-30,-40,-40,-30,-30,-20,
   -10,-20,-20,-20,-20,-20,-20,-10,
    20, 20,  0,  0,  0,  0, 20, 20,
    20, 30, 10,  0,  0, 10, 30, 20,
  ],
};

/** Static evaluation in centipawns from White's perspective */
export function evaluateBoardStatic(chess: Chess): number {
  if (chess.isCheckmate()) {
    return chess.turn() === "w" ? -99999 : 99999;
  }
  if (chess.isDraw() || chess.isStalemate() || chess.isThreefoldRepetition()) {
    return 0;
  }

  const board = chess.board();
  let score = 0;

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const piece = board[r][c];
      if (!piece) continue;
      const base = PIECE_VALUES[piece.type];
      const idx = piece.color === "w" ? r * 8 + c : (7 - r) * 8 + c;
      const bonus = PST[piece.type][idx] ?? 0;
      const val = base + bonus;
      score += piece.color === "w" ? val : -val;
    }
  }
  return score;
}

function moveOrderScore(m: Move): number {
  let s = 0;
  if (m.captured) {
    s += 10 * PIECE_VALUES[m.captured] - PIECE_VALUES[m.piece];
  }
  if (m.promotion) {
    s += PIECE_VALUES[m.promotion];
  }
  if (m.san.includes("+")) {
    s += 60;
  }
  return s;
}

function negamax(
  chess: Chess,
  depth: number,
  alpha: number,
  beta: number,
  colorMult: number
): number {
  if (chess.isCheckmate()) {
    return -90000 - depth * 100;
  }
  if (chess.isDraw() || chess.isStalemate()) {
    return 0;
  }
  if (depth <= 0) {
    return colorMult * evaluateBoardStatic(chess);
  }

  const moves = chess.moves({ verbose: true });
  moves.sort((a, b) => moveOrderScore(b) - moveOrderScore(a));

  let maxEval = -Infinity;
  for (const m of moves) {
    chess.move(m);
    const val = -negamax(chess, depth - 1, -beta, -alpha, -colorMult);
    chess.undo();
    if (val > maxEval) maxEval = val;
    if (val > alpha) alpha = val;
    if (alpha >= beta) break;
  }
  return maxEval;
}

export interface EngineResult {
  bestMove: Move | null;
  bestMoveUci: string;
  bestMoveSan: string;
  evalWhiteCp: number;
  pvSan: string[];
}

export function findBestMove(fen: string, depth = 2): EngineResult {
  const chess = new Chess(fen);
  const moves = chess.moves({ verbose: true });
  if (moves.length === 0) {
    return {
      bestMove: null,
      bestMoveUci: "",
      bestMoveSan: "",
      evalWhiteCp: evaluateBoardStatic(chess),
      pvSan: [],
    };
  }

  moves.sort((a, b) => moveOrderScore(b) - moveOrderScore(a));

  const colorMult = chess.turn() === "w" ? 1 : -1;
  let bestMove = moves[0];
  let bestVal = -Infinity;
  let alpha = -Infinity;
  const beta = Infinity;

  for (const m of moves) {
    chess.move(m);
    const val = -negamax(chess, Math.max(0, depth - 1), -beta, -alpha, -colorMult);
    chess.undo();
    if (val > bestVal) {
      bestVal = val;
      bestMove = m;
    }
    if (val > alpha) alpha = val;
  }

  // Build short 3-ply PV for coach grounding
  const pvSan: string[] = [];
  const pvChess = new Chess(fen);
  pvChess.move(bestMove);
  pvSan.push(bestMove.san);

  for (let ply = 0; ply < 2; ply++) {
    const replies = pvChess.moves({ verbose: true });
    if (replies.length === 0) break;
    replies.sort((a, b) => moveOrderScore(b) - moveOrderScore(a));
    const cm = pvChess.turn() === "w" ? 1 : -1;
    let replyBest = replies[0];
    let replyVal = -Infinity;
    for (const r of replies.slice(0, 14)) {
      pvChess.move(r);
      const rv = -negamax(pvChess, 0, -Infinity, Infinity, -cm);
      pvChess.undo();
      if (rv > replyVal) {
        replyVal = rv;
        replyBest = r;
      }
    }
    pvChess.move(replyBest);
    pvSan.push(replyBest.san);
  }

  return {
    bestMove,
    bestMoveUci: `${bestMove.from}${bestMove.to}${bestMove.promotion ?? ""}`,
    bestMoveSan: bestMove.san,
    evalWhiteCp: bestVal * colorMult,
    pvSan,
  };
}

/** Pick a bot move calibrated to BotPersona's ELO (supports human-like blunders at lower ELO) */
export function pickBotMove(fen: string, bot: BotPersona): Move | null {
  const chess = new Chess(fen);
  const moves = chess.moves({ verbose: true });
  if (moves.length === 0) return null;
  if (moves.length === 1) return moves[0];

  const colorMult = chess.turn() === "w" ? 1 : -1;
  const scored = moves.map((m) => {
    chess.move(m);
    const score = -negamax(
      chess,
      Math.max(0, bot.depth - 1),
      -Infinity,
      Infinity,
      -colorMult
    );
    chess.undo();
    return { move: m, score };
  });

  scored.sort((a, b) => b.score - a.score);

  // If checkmate in 1 is available and bot >= 700, always play it
  if (bot.elo >= 700 && scored[0].score > 80000) {
    return scored[0].move;
  }

  const roll = Math.random();
  if (roll < bot.blunderRate && scored.length > 2) {
    // Pick from weaker half for realistic beginner blunders
    const startIdx = Math.min(2, scored.length - 1);
    const endIdx = Math.min(scored.length, Math.max(startIdx + 1, Math.ceil(scored.length * 0.7)));
    const pick = startIdx + Math.floor(Math.random() * (endIdx - startIdx));
    return scored[pick].move;
  }

  // Slight variety among top 2 near-equal moves
  if (scored.length > 1 && Math.abs(scored[0].score - scored[1].score) < 35 && Math.random() < 0.35) {
    return scored[1].move;
  }

  return scored[0].move;
}

/** Analyze a student's move and return structured facts (grounding for AI Coach LLM) */
export function analyzeStudentMove(
  fenBefore: string,
  moveUci: string,
  playerColor: "w" | "b"
): MoveAnalysis {
  const beforeBest = findBestMove(fenBefore, 2);
  const chess = new Chess(fenBefore);
  const from = moveUci.slice(0, 2);
  const to = moveUci.slice(2, 4);
  const promotion = moveUci.length > 4 ? (moveUci[4] as PieceSymbol) : undefined;
  const played = chess.move({ from, to, promotion });
  const fenAfter = chess.fen();

  const afterBest = findBestMove(fenAfter, 2);

  const sign = playerColor === "w" ? 1 : -1;
  const evalBeforePlayer = beforeBest.evalWhiteCp * sign;
  const evalAfterPlayer = afterBest.evalWhiteCp * sign;
  const deltaCp = evalAfterPlayer - evalBeforePlayer;

  let classification: MoveClassification = "Langkah Bagus";
  if (
    moveUci === beforeBest.bestMoveUci ||
    deltaCp >= -20 ||
    chess.isCheckmate()
  ) {
    classification = "Langkah Terbaik";
  } else if (deltaCp >= -65) {
    classification = "Langkah Bagus";
  } else if (deltaCp >= -150) {
    classification = "Kurang Tepat";
  } else if (deltaCp >= -280) {
    classification = "Kesalahan";
  } else {
    classification = "Blunder";
  }

  // Extract concrete chess facts so AI Coach never hallucinates
  const facts: string[] = [];
  if (chess.isCheckmate()) {
    facts.push("Langkah ini langsung menghasilkan SKAKMAT dan memenangkan permainan!");
  } else if (played.captured) {
    facts.push(
      `${PIECE_NAME_ID[played.piece]} berhasil memakan ${PIECE_NAME_ID[played.captured]} lawan di kotak ${played.to}.`
    );
  }

  if (afterBest.bestMove) {
    const opp = afterBest.bestMove;
    if (afterBest.evalWhiteCp * sign < -80000) {
      facts.push(
        `Bahaya besar! Lawan bisa membalas dengan ${opp.san} yang mengarah pada skakmat.`
      );
    } else if (opp.captured && deltaCp < -120) {
      facts.push(
        `Setelah langkah ini, lawan bisa langsung memakan ${PIECE_NAME_ID[opp.captured]} kamu di ${opp.to} dengan ${opp.san}.`
      );
    }
  }

  if (beforeBest.bestMove && moveUci !== beforeBest.bestMoveUci && deltaCp < -90) {
    if (beforeBest.evalWhiteCp * sign > 80000) {
      facts.push(
        `Kamu melewatkan peluang skakmat dengan langkah ${beforeBest.bestMoveSan}!`
      );
    } else if (beforeBest.bestMove.captured) {
      facts.push(
        `Langkah ${beforeBest.bestMoveSan} lebih kuat karena bisa merebut ${PIECE_NAME_ID[beforeBest.bestMove.captured]} lawan di ${beforeBest.bestMove.to}.`
      );
    } else {
      facts.push(
        `Alternatif terbaik versi engine adalah ${beforeBest.bestMoveSan} (lanjutannya: ${beforeBest.pvSan.join(" → ")}).`
      );
    }
  }

  if (facts.length === 0) {
    facts.push(
      `${PIECE_NAME_ID[played.piece]} dipindahkan ke ${played.to} untuk menjaga koordinasi posisi.`
    );
  }

  return {
    moveSan: played.san,
    moveUci,
    fenBefore,
    fenAfter,
    evalBeforeCp: beforeBest.evalWhiteCp,
    evalAfterCp: afterBest.evalWhiteCp,
    deltaCp,
    classification,
    bestMoveSan: beforeBest.bestMoveSan || played.san,
    bestMoveUci: beforeBest.bestMoveUci || moveUci,
    pvSan: beforeBest.pvSan,
    facts,
  };
}
