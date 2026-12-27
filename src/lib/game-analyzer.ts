"use client";

import { Chess, type PieceSymbol } from "chess.js";
import { evaluateBatchWithStockfish } from "@/lib/stockfish-client";
import type {
  AnalyzedGameRecord,
  GameMoveClassification,
  GameReviewPly,
} from "@/types/ssci";

const PIECE_VALUES: Record<PieceSymbol, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 0,
};

function netMaterialForColor(chess: Chess, color: "w" | "b"): number {
  let total = 0;
  for (const row of chess.board()) {
    for (const sq of row) {
      if (!sq) continue;
      total += sq.color === color ? PIECE_VALUES[sq.type] : -PIECE_VALUES[sq.type];
    }
  }
  return total;
}

/**
 * Compute genuine tactical sacrifice size on `fenAfter` (opponent to move):
 * compares mover's net material BEFORE their move against the worst net material
 * after opponent executes their strongest immediate legal capture (accounting for
 * 1 mover recapture back). Returns >= 200 when a real sacrifice (e.g., Bxh7+, Qxg7,
 * Rxf6, Qh5 leaving a rook/piece en prise) is offered!
 */
export function computeOfferedSacrificeCp(
  fenBefore: string,
  fenAfter: string,
  moverColor: "w" | "b"
): number {
  try {
    const before = new Chess(fenBefore);
    const after = new Chess(fenAfter);
    if (after.isCheckmate() || after.isDraw()) return 0;

    const baseNet = netMaterialForColor(before, moverColor);
    const oppCaptures = after
      .moves({ verbose: true })
      .filter((m) => Boolean(m.captured));
    if (oppCaptures.length === 0) return 0;

    let worstNetAfterRecapture = baseNet;
    for (const cap of oppCaptures) {
      after.move(cap);
      if (after.isCheckmate()) {
        after.undo();
        continue;
      }
      // Assume mover recaptures best available piece on the same square or elsewhere
      let bestBack = netMaterialForColor(after, moverColor);
      const recaptures = after
        .moves({ verbose: true })
        .filter((r) => Boolean(r.captured));
      for (const rec of recaptures) {
        after.move(rec);
        const sc = netMaterialForColor(after, moverColor);
        if (sc > bestBack) bestBack = sc;
        after.undo();
      }
      if (bestBack < worstNetAfterRecapture) {
        worstNetAfterRecapture = bestBack;
      }
      after.undo();
    }

    return Math.max(0, baseNet - worstNetAfterRecapture);
  } catch {
    return 0;
  }
}

/**
 * Calibrated Win% curve (Lichess/Chess.com style) converting White centipawn eval -> [0, 100]
 */
export function cpToWinPct(cp: number): number {
  const clamped = Math.max(-1200, Math.min(1200, cp));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * clamped)) - 1);
}

/**
 * Converts a single move's Win% drop to a 0–100 accuracy score.
 */
export function moveAccuracyFromWinDrop(winDrop: number): number {
  const drop = Math.max(0, winDrop);
  const raw = 103.1668 * Math.exp(-0.04354 * drop) - 3.1669;
  return Math.max(0, Math.min(100, raw));
}

/** Sacrifice scan is only useful when the ply could still be labelled brilliant. */
export function needsSacrificeCheck(params: {
  cpl: number;
  isBestMove: boolean;
  evalBeforeForMover: number;
  evalAfterForMover: number;
}): boolean {
  const { cpl, isBestMove, evalBeforeForMover, evalAfterForMover } = params;
  return (
    (isBestMove || cpl <= 10) &&
    evalAfterForMover >= 150 &&
    evalBeforeForMover < 900
  );
}

export function classifyPly(params: {
  cpl: number;
  isBestMove: boolean;
  evalBeforeForMover: number;
  evalAfterForMover: number;
  /** True offered sacrifice (opponent can win >=200cp immediately, yet engine still loves mover!) */
  offeredSacrificeCp: number;
}): GameMoveClassification {
  const {
    cpl,
    isBestMove,
    evalBeforeForMover,
    evalAfterForMover,
    offeredSacrificeCp,
  } = params;

  // Missed mate or walked into forced mate
  if (evalBeforeForMover > 50000 && evalAfterForMover < 1000) {
    return "blunder";
  }
  if (evalAfterForMover < -50000 && evalBeforeForMover > -1000) {
    return "blunder";
  }

  // Brilliant (!!): best/near-best move sacrificing >=200cp in a non-trivial position
  // while maintaining clear advantage (>= +150cp or forced mate)
  if (
    (isBestMove || cpl <= 10) &&
    offeredSacrificeCp >= 200 &&
    evalAfterForMover >= 150 &&
    evalBeforeForMover < 900
  ) {
    return "brilliant";
  }

  if (isBestMove || cpl <= 15) return "best";
  if (cpl <= 50) return "good";
  if (cpl <= 100) return "inaccuracy";
  if (cpl <= 200) return "mistake";
  return "blunder";
}

function uciToSan(fen: string, uci: string): string {
  if (!uci || uci.length < 4) return "-";
  try {
    const c = new Chess(fen);
    const m = c.move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      promotion: (uci[4] as PieceSymbol | undefined) ?? "q",
    });
    return m?.san ?? uci;
  } catch {
    return uci;
  }
}

export interface PgnValidationResult {
  valid: boolean;
  error?: string;
  headers: Record<string, string>;
  startFen: string;
  moveCount: number;
  sanMoves: string[];
  normalizedPgn: string;
}

export function validateAndParsePgn(pgnInput: string): PgnValidationResult {
  const defaultFen = new Chess().fen();
  const trimmed = pgnInput.trim();
  if (!trimmed) {
    return {
      valid: false,
      error: "PGN masih kosong. Tempel teks PGN atau pilih file .pgn terlebih dahulu.",
      headers: {},
      startFen: defaultFen,
      moveCount: 0,
      sanMoves: [],
      normalizedPgn: "",
    };
  }

  try {
    const chess = new Chess();
    chess.loadPgn(trimmed);
    const sanMoves = chess.history();
    if (sanMoves.length === 0) {
      return {
        valid: false,
        error: "PGN valid secara format, tetapi tidak mengandung satu pun langkah catur.",
        headers: {},
        startFen: defaultFen,
        moveCount: 0,
        sanMoves: [],
        normalizedPgn: "",
      };
    }

    const headers: Record<string, string> = {};
    for (const [k, v] of Object.entries(chess.header())) {
      if (v) headers[k] = v;
    }

    // Honor custom [FEN "..."] header inside drill/endgame/puzzle PGNs!
    const rawHeaderFen = headers["FEN"]?.trim();
    let startFen = defaultFen;
    if (rawHeaderFen) {
      try {
        startFen = new Chess(rawHeaderFen).fen();
      } catch {
        startFen = defaultFen;
      }
    }

    return {
      valid: true,
      headers,
      startFen,
      moveCount: sanMoves.length,
      sanMoves,
      normalizedPgn: chess.pgn(),
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Format PGN tidak sah.";
    return {
      valid: false,
      error: `PGN tidak valid menurut aturan FIDE (${msg}). Periksa kembali notasi langkahnya.`,
      headers: {},
      startFen: defaultFen,
      moveCount: 0,
      sanMoves: [],
      normalizedPgn: "",
    };
  }
}

export interface AnalyzeGameOptions {
  pgn: string;
  studentId: string;
  source: "bot" | "pgn_import";
  opponentName: string;
  botLevel?: number;
  playerColor: "white" | "black";
  result?: "win" | "loss" | "draw";
  depth?: number;
  onProgress?: (currentPly: number, totalPlies: number) => void;
  signal?: AbortSignal;
}

export async function analyzeFullGameWithStockfish(
  options: AnalyzeGameOptions
): Promise<Omit<AnalyzedGameRecord, "id" | "createdAt">> {
  const parsed = validateAndParsePgn(options.pgn);
  if (!parsed.valid) {
    throw new Error(parsed.error ?? "PGN tidak valid.");
  }

  const isMobile =
    typeof window !== "undefined" && window.innerWidth < 768;
  const targetDepth = options.depth ?? (isMobile ? 8 : 10);
  const moveTimeMs = isMobile ? 280 : 380;

  // Initialize replay from parsed.startFen so custom [FEN] PGNs replay faithfully!
  const replay = new Chess(parsed.startFen);
  const snapshots: {
    ply: number;
    moveNumber: number;
    color: "w" | "b";
    fenBefore: string;
    fenAfter: string;
    movePlayedUci: string;
    movePlayedSan: string;
  }[] = [];

  for (let i = 0; i < parsed.sanMoves.length; i++) {
    const fenBefore = replay.fen();
    const color = replay.turn();
    const moveObj = replay.move(parsed.sanMoves[i]);
    if (!moveObj) break;
    const fenAfter = replay.fen();

    snapshots.push({
      ply: i + 1,
      moveNumber: Math.floor(i / 2) + 1,
      color,
      fenBefore,
      fenAfter,
      movePlayedUci: `${moveObj.from}${moveObj.to}${moveObj.promotion ?? ""}`,
      movePlayedSan: moveObj.san,
    });
  }

  // Evaluate N+1 unique positions in parallel across 2 Stockfish Web Workers (~2x faster!)
  const fensToEval: string[] = [
    snapshots[0]?.fenBefore ?? parsed.startFen,
    ...snapshots.map((s) => s.fenAfter),
  ];

  const evals = await evaluateBatchWithStockfish(fensToEval, targetDepth, {
    moveTimeMs,
    concurrency: isMobile ? 1 : 2,
    signal: options.signal,
    onProgress: (done) => {
      options.onProgress?.(Math.min(done, snapshots.length), snapshots.length);
    },
  });

  const plies: GameReviewPly[] = [];
  const whiteAccList: number[] = [];
  const blackAccList: number[] = [];

  for (let i = 0; i < snapshots.length; i++) {
    const snap = snapshots[i];
    const before = evals[i];
    const after = evals[i + 1];

    const sign = snap.color === "w" ? 1 : -1;
    const evalBeforeForMover = before.evalWhiteCp * sign;
    const evalAfterForMover = after.evalWhiteCp * sign;

    const clampedBefore = Math.max(-1200, Math.min(1200, evalBeforeForMover));
    const clampedAfter = Math.max(-1200, Math.min(1200, evalAfterForMover));
    const cpl = Math.max(0, Math.round(clampedBefore - clampedAfter));

    const isBestMove =
      before.bestMoveUci === snap.movePlayedUci ||
      (snap.movePlayedSan.endsWith("#") && evalAfterForMover > 50000);

    const offeredSacrificeCp = needsSacrificeCheck({
      cpl,
      isBestMove,
      evalBeforeForMover,
      evalAfterForMover,
    })
      ? computeOfferedSacrificeCp(snap.fenBefore, snap.fenAfter, snap.color)
      : 0;

    const classification = classifyPly({
      cpl,
      isBestMove,
      evalBeforeForMover,
      evalAfterForMover,
      offeredSacrificeCp,
    });

    const winBefore = cpToWinPct(evalBeforeForMover);
    const winAfter = cpToWinPct(evalAfterForMover);
    const acc = moveAccuracyFromWinDrop(winBefore - winAfter);
    if (snap.color === "w") whiteAccList.push(acc);
    else blackAccList.push(acc);

    plies.push({
      ply: snap.ply,
      moveNumber: snap.moveNumber,
      color: snap.color,
      fenBefore: snap.fenBefore,
      fenAfter: snap.fenAfter,
      movePlayedUci: snap.movePlayedUci,
      movePlayedSan: snap.movePlayedSan,
      bestMoveUci: before.bestMoveUci || snap.movePlayedUci,
      bestMoveSan: before.bestMoveUci
        ? uciToSan(snap.fenBefore, before.bestMoveUci)
        : snap.movePlayedSan,
      evalBeforeCp: before.evalWhiteCp,
      evalAfterCp: after.evalWhiteCp,
      cpl,
      classification,
      retrySolved: false,
    });
  }

  const avg = (arr: number[]) =>
    arr.length > 0 ? Math.round(arr.reduce((a, b) => a + b, 0) / arr.length) : 100;

  const accuracyWhite = avg(whiteAccList);
  const accuracyBlack = avg(blackAccList);
  const playerSide = options.playerColor === "white" ? "w" : "b";
  const playerPlies = plies.filter((p) => p.color === playerSide);

  let derivedResult: "win" | "loss" | "draw" = options.result ?? "draw";
  if (!options.result) {
    const resHeader = parsed.headers["Result"];
    if (resHeader === "1-0") {
      derivedResult = options.playerColor === "white" ? "win" : "loss";
    } else if (resHeader === "0-1") {
      derivedResult = options.playerColor === "black" ? "win" : "loss";
    } else {
      const lastEval = evals[evals.length - 1]?.evalWhiteCp ?? 0;
      const signed = lastEval * (options.playerColor === "white" ? 1 : -1);
      derivedResult = signed > 150 ? "win" : signed < -150 ? "loss" : "draw";
    }
  }

  return {
    studentId: options.studentId,
    source: options.source,
    opponentName: options.opponentName,
    botLevel: options.botLevel,
    playerColor: options.playerColor,
    result: derivedResult,
    pgn: parsed.normalizedPgn,
    accuracyWhite,
    accuracyBlack,
    playerAccuracy: options.playerColor === "white" ? accuracyWhite : accuracyBlack,
    blunderCount: playerPlies.filter((p) => p.classification === "blunder").length,
    mistakeCount: playerPlies.filter((p) => p.classification === "mistake").length,
    inaccuracyCount: playerPlies.filter((p) => p.classification === "inaccuracy").length,
    brilliantCount: playerPlies.filter((p) => p.classification === "brilliant").length,
    bestCount: playerPlies.filter((p) => p.classification === "best").length,
    plies,
  };
}
