"use client";

import { Chess, type Move, type PieceSymbol } from "chess.js";
import {
  evaluateBoardStatic,
  findBestMove,
  PIECE_NAME_ID,
} from "@/lib/chess-engine";
import type { BotPersona, MoveAnalysis, MoveClassification } from "@/types/ssci";

export interface StockfishEvalResult {
  bestMoveUci: string;
  evalWhiteCp: number;
  isMate: boolean;
  mateIn?: number;
  pvUci: string[];
  engineName: "Stockfish WASM" | "Fallback Engine";
}

// Mini opening variety book for Levels 1–3 so kids don't face identical openings every game
const OPENING_VARIETY: Record<string, string[]> = {
  "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w": ["e2e4", "d2d4", "g1f3", "c2c4"],
  "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b": ["e7e5", "c7c5", "e7e6", "c7c6"],
  "rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR b": ["d7d5", "g8f6", "e7e6"],
  "rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b": ["b8c6", "g8f6", "d7d6"],
  "rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w": ["g1f3", "f1c4", "b1c3"],
};

function fenPositionKey(fen: string): string {
  const parts = fen.split(" ");
  return `${parts[0]} ${parts[1]}`;
}

const STOCKFISH_IDLE_MS = 5 * 60 * 1000;

class StockfishWorkerInstance {
  private worker: Worker | null = null;
  private readyPromise: Promise<boolean> | null = null;
  private busy: Promise<unknown> = Promise.resolve();
  private idleTimer: ReturnType<typeof setTimeout> | null = null;

  private clearIdleTimer() {
    if (this.idleTimer !== null) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
  }

  private scheduleIdleTerminate() {
    this.clearIdleTimer();
    if (typeof window === "undefined") return;
    this.idleTimer = setTimeout(() => {
      this.terminate();
    }, STOCKFISH_IDLE_MS);
  }

  public terminate() {
    this.clearIdleTimer();
    try {
      this.worker?.terminate();
    } catch {
      // ignore
    }
    this.worker = null;
    this.readyPromise = null;
  }

  private failInit(resolve: (ok: boolean) => void) {
    this.terminate();
    resolve(false);
  }

  private init(): Promise<boolean> {
    if (typeof window === "undefined" || typeof Worker === "undefined") {
      return Promise.resolve(false);
    }
    if (this.readyPromise) return this.readyPromise;

    this.readyPromise = new Promise<boolean>((resolve) => {
      try {
        const useWasm = typeof WebAssembly === "object";
        const scriptUrl = useWasm
          ? "/stockfish/stockfish.wasm.js"
          : "/stockfish/stockfish.js";
        const worker = new Worker(scriptUrl);
        this.worker = worker;

        let settled = false;
        const timer = setTimeout(() => {
          if (!settled) {
            settled = true;
            this.failInit(resolve);
          }
        }, 4500);

        const onInitMsg = (e: MessageEvent) => {
          const line = String(e.data ?? "");
          if (line.includes("uciok")) {
            worker.postMessage("isready");
          } else if (line.includes("readyok")) {
            worker.removeEventListener("message", onInitMsg);
            clearTimeout(timer);
            if (!settled) {
              settled = true;
              this.scheduleIdleTerminate();
              resolve(true);
            }
          }
        };

        worker.addEventListener("message", onInitMsg);
        worker.onerror = () => {
          clearTimeout(timer);
          if (!settled) {
            settled = true;
            this.failInit(resolve);
          }
        };

        worker.postMessage("uci");
      } catch {
        this.failInit(resolve);
      }
    });

    return this.readyPromise;
  }

  /** Wait for UCI readyok after flushing any pending search to prevent stale bestmove races */
  private waitReady(worker: Worker, timeoutMs = 1500): Promise<void> {
    return new Promise((resolve) => {
      let done = false;
      const timer = setTimeout(() => {
        if (!done) {
          done = true;
          worker.removeEventListener("message", onReady);
          resolve();
        }
      }, timeoutMs);
      const onReady = (e: MessageEvent) => {
        if (String(e.data ?? "").trim() === "readyok") {
          if (!done) {
            done = true;
            clearTimeout(timer);
            worker.removeEventListener("message", onReady);
            resolve();
          }
        }
      };
      worker.addEventListener("message", onReady);
      worker.postMessage("stop");
      worker.postMessage("isready");
    });
  }

  private runSerialized<T>(task: () => Promise<T>): Promise<T> {
    const next = this.busy.then(task, task);
    this.busy = next.catch(() => {});
    return next;
  }

  public async evaluate(
    fen: string,
    options: {
      skillLevel?: number;
      elo?: number;
      depth?: number;
      moveTimeMs?: number;
      signal?: AbortSignal;
    } = {}
  ): Promise<StockfishEvalResult> {
    const skillLevel = options.skillLevel ?? 20;
    const depth = options.depth ?? 12;
    const moveTimeMs = options.moveTimeMs ?? 900;

    return this.runSerialized(async () => {
      if (options.signal?.aborted) {
        throw new Error("Analisis dibatalkan.");
      }

      this.clearIdleTimer();
      const ok = await this.init();
      const worker = this.worker;

      if (!ok || !worker) {
        const fallback = findBestMove(
          fen,
          Math.min(3, Math.max(1, Math.ceil(depth / 4)))
        );
        this.scheduleIdleTerminate();
        return {
          bestMoveUci: fallback.bestMoveUci,
          evalWhiteCp: fallback.evalWhiteCp,
          isMate: Math.abs(fallback.evalWhiteCp) > 50000,
          pvUci: fallback.bestMoveUci ? [fallback.bestMoveUci] : [],
          engineName: "Fallback Engine",
        };
      }

      // 1. Strict UCI barrier: flush previous search & wait for readyok
      await this.waitReady(worker);

      if (options.signal?.aborted) {
        throw new Error("Analisis dibatalkan.");
      }

      // 2. Configure strength cleanly before search starts
      worker.postMessage(
        `setoption name Skill Level value ${Math.max(0, Math.min(20, skillLevel))}`
      );
      if (options.elo && options.elo >= 1350 && options.elo < 2500) {
        worker.postMessage("setoption name UCI_LimitStrength value true");
        worker.postMessage(
          `setoption name UCI_Elo value ${Math.max(1350, Math.min(2450, Math.round(options.elo)))}`
        );
      } else {
        worker.postMessage("setoption name UCI_LimitStrength value false");
      }

      const sideToMove = fen.split(" ")[1] === "b" ? "b" : "w";

      return new Promise<StockfishEvalResult>((resolve, reject) => {
        let bestMoveUci = "";
        let lastScoreCp = 0;
        let isMate = false;
        let mateIn: number | undefined;
        let pvUci: string[] = [];
        let done = false;

        const cleanup = () => {
          clearTimeout(timeout);
          worker.removeEventListener("message", onMessage);
          options.signal?.removeEventListener("abort", onAbort);
        };

        const finish = () => {
          if (done) return;
          done = true;
          cleanup();

          const evalWhiteCp = sideToMove === "w" ? lastScoreCp : -lastScoreCp;

          if (!bestMoveUci || bestMoveUci === "(none)") {
            const fb = findBestMove(fen, 2);
            resolve({
              bestMoveUci: fb.bestMoveUci,
              evalWhiteCp: fb.evalWhiteCp,
              isMate: Math.abs(fb.evalWhiteCp) > 50000,
              pvUci: fb.bestMoveUci ? [fb.bestMoveUci] : [],
              engineName: "Fallback Engine",
            });
            return;
          }

          resolve({
            bestMoveUci,
            evalWhiteCp,
            isMate,
            mateIn,
            pvUci,
            engineName: "Stockfish WASM",
          });
        };

        const onAbort = () => {
          if (done) return;
          done = true;
          cleanup();
          try {
            worker.postMessage("stop");
          } catch {
            // ignore
          }
          reject(new Error("Analisis dibatalkan oleh pengguna."));
        };

        options.signal?.addEventListener("abort", onAbort, { once: true });

        const timeout = setTimeout(() => {
          try {
            worker.postMessage("stop");
          } catch {
            // ignore
          }
          finish();
        }, moveTimeMs + 1500);

        const onMessage = (e: MessageEvent) => {
          const line = String(e.data ?? "").trim();
          if (line.startsWith("info ") && line.includes(" score ")) {
            const mateMatch = line.match(/score mate (-?\d+)/);
            const cpMatch = line.match(/score cp (-?\d+)/);
            if (mateMatch) {
              const m = Number(mateMatch[1]);
              isMate = true;
              mateIn = m;
              lastScoreCp =
                m > 0
                  ? 99000 - Math.abs(m) * 100
                  : -99000 + Math.abs(m) * 100;
            } else if (cpMatch) {
              isMate = false;
              mateIn = undefined;
              lastScoreCp = Number(cpMatch[1]);
            }
            const pvMatch = line.match(/ pv (.+)$/);
            if (pvMatch) {
              pvUci = pvMatch[1].trim().split(/\s+/).slice(0, 5);
            }
          } else if (line.startsWith("bestmove ")) {
            bestMoveUci = line.split(/\s+/)[1] ?? "";
            finish();
          }
        };

        worker.addEventListener("message", onMessage);
        worker.postMessage(`position fen ${fen}`);
        worker.postMessage(`go depth ${depth} movetime ${moveTimeMs}`);
      }).finally(() => {
        this.scheduleIdleTerminate();
      });
    });
  }
}

const primaryEngine = new StockfishWorkerInstance();
let secondaryEngine: StockfishWorkerInstance | null = null;

function getPoolWorkers(concurrency: number): StockfishWorkerInstance[] {
  if (concurrency <= 1) return [primaryEngine];
  if (!secondaryEngine) secondaryEngine = new StockfishWorkerInstance();
  return [primaryEngine, secondaryEngine];
}

function getBotEngine(): StockfishWorkerInstance {
  if (!secondaryEngine) secondaryEngine = new StockfishWorkerInstance();
  return secondaryEngine;
}

export function disposeStockfishWorkers() {
  primaryEngine.terminate();
  secondaryEngine?.terminate();
  secondaryEngine = null;
}

export async function evaluateWithStockfish(
  fen: string,
  depth = 12,
  opts: { moveTimeMs?: number; signal?: AbortSignal } = {}
): Promise<StockfishEvalResult> {
  return primaryEngine.evaluate(fen, {
    skillLevel: 20,
    depth,
    moveTimeMs: opts.moveTimeMs ?? 900,
    signal: opts.signal,
  });
}

/**
 * Evaluate a list of FENs across a 2-worker Stockfish pool (~2x faster Game Review!).
 */
export async function evaluateBatchWithStockfish(
  fens: string[],
  depth = 10,
  opts: {
    moveTimeMs?: number;
    concurrency?: number;
    signal?: AbortSignal;
    onProgress?: (done: number, total: number) => void;
  } = {}
): Promise<StockfishEvalResult[]> {
  const results = new Array<StockfishEvalResult>(fens.length);
  const workers = getPoolWorkers(opts.concurrency ?? 2);
  let cursor = 0;
  let completed = 0;

  async function runWorker(worker: StockfishWorkerInstance) {
    while (true) {
      if (opts.signal?.aborted) {
        throw new Error("Analisis dibatalkan oleh pengguna.");
      }
      const idx = cursor++;
      if (idx >= fens.length) return;
      const fen = fens[idx];
      const c = new Chess(fen);
      if (c.isCheckmate()) {
        const winnerIsWhite = c.turn() === "b";
        results[idx] = {
          bestMoveUci: "",
          evalWhiteCp: winnerIsWhite ? 99000 : -99000,
          isMate: true,
          mateIn: 0,
          pvUci: [],
          engineName: "Stockfish WASM",
        };
      } else if (c.isDraw()) {
        results[idx] = {
          bestMoveUci: "",
          evalWhiteCp: 0,
          isMate: false,
          pvUci: [],
          engineName: "Stockfish WASM",
        };
      } else {
        results[idx] = await worker.evaluate(fen, {
          skillLevel: 20,
          depth,
          moveTimeMs: opts.moveTimeMs ?? 420,
          signal: opts.signal,
        });
      }
      completed++;
      opts.onProgress?.(completed, fens.length);
    }
  }

  await Promise.all(workers.map((w) => runWorker(w)));
  return results;
}

/** Pick a single realistic beginner inaccuracy (avoids double-roll bug!) */
function pickHumanBeginnerInaccuracy(fen: string): Move | null {
  const chess = new Chess(fen);
  const legal = chess.moves({ verbose: true });
  if (legal.length <= 2) return legal[0] ?? null;

  const sign = chess.turn() === "w" ? 1 : -1;
  const scored = legal
    .map((m) => {
      chess.move(m);
      const sc = evaluateBoardStatic(chess) * sign;
      chess.undo();
      return { move: m, sc };
    })
    .sort((a, b) => b.sc - a.sc);

  // Pick from middle-lower band (not the #1 best move, avoiding pure suicide every time)
  const startIdx = Math.min(2, scored.length - 1);
  const endIdx = Math.min(scored.length, Math.max(startIdx + 1, Math.ceil(scored.length * 0.65)));
  const idx = startIdx + Math.floor(Math.random() * (endIdx - startIdx));
  return scored[idx].move;
}

/**
 * Pick a calibrated Stockfish WASM bot move with natural thinking delay (400–800ms),
 * single-roll beginner inaccuracy for Levels 1–2, and opening variety for Levels 1–3.
 */
export async function pickStockfishBotMove(
  fen: string,
  bot: BotPersona,
  signal?: AbortSignal
): Promise<{ move: Move | null; evalWhiteCp: number; engineName: string }> {
  const startedAt = Date.now();
  const chess = new Chess(fen);
  const legalMoves = chess.moves({ verbose: true });
  if (legalMoves.length === 0) {
    return { move: null, evalWhiteCp: 0, engineName: "Stockfish WASM" };
  }

  let chosenMove: Move | null = null;
  let evalWhiteCp = evaluateBoardStatic(chess);
  let engineName = "Stockfish WASM";

  // 1. Opening variety for Levels 1–3 in early moves
  const bookMoves = OPENING_VARIETY[fenPositionKey(fen)];
  if (bot.elo <= 1200 && bookMoves && bookMoves.length > 0 && Math.random() < 0.72) {
    const pickUci = bookMoves[Math.floor(Math.random() * bookMoves.length)];
    chosenMove =
      legalMoves.find((m) => `${m.from}${m.to}${m.promotion ?? ""}` === pickUci) ?? null;
  }

  // 2. Single-roll controlled friendly inaccuracy for Levels 1–3
  if (!chosenMove && bot.blunderRate > 0 && Math.random() < bot.blunderRate) {
    chosenMove = pickHumanBeginnerInaccuracy(fen);
    if (chosenMove) {
      chess.move(chosenMove);
      evalWhiteCp = evaluateBoardStatic(chess);
      chess.undo();
    }
  }

  // 3. Stockfish WASM Web Worker search (with UCI_Elo calibration for 1400–2400)
  if (!chosenMove) {
    const moveTimeMs = bot.elo >= 2000 ? 1050 : bot.elo >= 1200 ? 700 : 420;
    const res = await getBotEngine().evaluate(fen, {
      skillLevel: bot.skillLevel,
      elo: bot.elo,
      depth: bot.depth,
      moveTimeMs,
      signal,
    });
    evalWhiteCp = res.evalWhiteCp;
    engineName = res.engineName;

    if (res.bestMoveUci && res.bestMoveUci.length >= 4) {
      const from = res.bestMoveUci.slice(0, 2);
      const to = res.bestMoveUci.slice(2, 4);
      const promo = res.bestMoveUci[4] as PieceSymbol | undefined;
      chosenMove =
        legalMoves.find(
          (m) => m.from === from && m.to === to && (!promo || m.promotion === promo)
        ) ?? null;
    }
  }

  if (!chosenMove) {
    chosenMove = legalMoves[0];
  }

  // Natural human-like thinking delay (400–780ms)
  const elapsed = Date.now() - startedAt;
  const targetDelay = 400 + Math.floor(Math.random() * 340);
  if (elapsed < targetDelay) {
    await new Promise((r) => setTimeout(r, targetDelay - elapsed));
  }

  return { move: chosenMove, evalWhiteCp, engineName };
}

function uciListToSan(startFen: string, pvUci: string[]): string[] {
  const out: string[] = [];
  try {
    const c = new Chess(startFen);
    for (const uci of pvUci.slice(0, 4)) {
      if (uci.length < 4) break;
      const m = c.move({
        from: uci.slice(0, 2),
        to: uci.slice(2, 4),
        promotion: (uci[4] as PieceSymbol | undefined) ?? undefined,
      });
      if (!m) break;
      out.push(m.san);
    }
  } catch {
    // ignore
  }
  return out;
}

/**
 * Ground student's move analysis on Stockfish WASM so Coach Pipo & the Hint button
 * ALWAYS agree (eliminates depth-2 negamax horizon-effect false blunders!).
 */
export async function analyzeStudentMoveWithStockfish(
  fenBefore: string,
  moveUci: string,
  playerColor: "w" | "b",
  depth = 10,
  signal?: AbortSignal
): Promise<MoveAnalysis> {
  const chess = new Chess(fenBefore);
  const from = moveUci.slice(0, 2);
  const to = moveUci.slice(2, 4);
  const promotion = moveUci.length > 4 ? (moveUci[4] as PieceSymbol) : undefined;
  const played = chess.move({ from, to, promotion });
  const fenAfter = chess.fen();

  const beforeSf = await evaluateWithStockfish(fenBefore, depth, {
    moveTimeMs: 420,
    signal,
  });

  let afterEvalWhiteCp = 0;
  let afterBestUci = "";
  if (chess.isCheckmate()) {
    afterEvalWhiteCp = playerColor === "w" ? 99000 : -99000;
  } else if (chess.isDraw()) {
    afterEvalWhiteCp = 0;
  } else {
    const afterSf = await evaluateWithStockfish(fenAfter, depth, {
      moveTimeMs: 420,
      signal,
    });
    afterEvalWhiteCp = afterSf.evalWhiteCp;
    afterBestUci = afterSf.bestMoveUci;
  }

  const sign = playerColor === "w" ? 1 : -1;
  const clampedBefore = Math.max(-1200, Math.min(1200, beforeSf.evalWhiteCp * sign));
  const clampedAfter = Math.max(-1200, Math.min(1200, afterEvalWhiteCp * sign));
  const deltaCp = Math.round(clampedAfter - clampedBefore);

  let classification: MoveClassification = "Langkah Bagus";
  const missedMate = beforeSf.evalWhiteCp * sign > 50000 && afterEvalWhiteCp * sign < 1000;
  const walkedIntoMate = afterEvalWhiteCp * sign < -50000 && beforeSf.evalWhiteCp * sign > -1000;

  if (missedMate || walkedIntoMate) {
    classification = "Blunder";
  } else if (
    moveUci === beforeSf.bestMoveUci ||
    deltaCp >= -15 ||
    chess.isCheckmate()
  ) {
    classification = "Langkah Terbaik";
  } else if (deltaCp >= -55) {
    classification = "Langkah Bagus";
  } else if (deltaCp >= -110) {
    classification = "Kurang Tepat";
  } else if (deltaCp >= -210) {
    classification = "Kesalahan";
  } else {
    classification = "Blunder";
  }

  const pvSan = uciListToSan(fenBefore, beforeSf.pvUci);
  const bestMoveSan = pvSan[0] || played.san;

  const facts: string[] = [];
  if (chess.isCheckmate()) {
    facts.push("Langkah ini langsung menghasilkan SKAKMAT dan memenangkan permainan!");
  } else if (played.captured) {
    facts.push(
      `${PIECE_NAME_ID[played.piece]} berhasil memakan ${PIECE_NAME_ID[played.captured]} lawan di kotak ${played.to}.`
    );
  }

  if (afterBestUci.length >= 4 && !chess.isGameOver()) {
    try {
      const oppChess = new Chess(fenAfter);
      const opp = oppChess.move({
        from: afterBestUci.slice(0, 2),
        to: afterBestUci.slice(2, 4),
        promotion: afterBestUci[4] as PieceSymbol | undefined,
      });
      if (afterEvalWhiteCp * sign < -50000) {
        facts.push(`Bahaya besar! Lawan bisa membalas ${opp.san} menuju skakmat paksa.`);
      } else if (opp.captured && deltaCp < -110) {
        facts.push(
          `Setelah langkah ini, lawan bisa membalas ${opp.san} dan memakan ${PIECE_NAME_ID[opp.captured]} kamu di ${opp.to}.`
        );
      }
    } catch {
      // ignore
    }
  }

  if (beforeSf.bestMoveUci && moveUci !== beforeSf.bestMoveUci && deltaCp < -70) {
    if (missedMate) {
      facts.push(`Kamu melewatkan peluang skakmat paksa dengan ${bestMoveSan}!`);
    } else {
      facts.push(
        `Alternatif terbaik versi Stockfish adalah ${bestMoveSan}${
          pvSan.length > 1 ? ` (lanjutan: ${pvSan.join(" → ")})` : ""
        }.`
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
    evalBeforeCp: beforeSf.evalWhiteCp,
    evalAfterCp: afterEvalWhiteCp,
    deltaCp,
    classification,
    bestMoveSan,
    bestMoveUci: beforeSf.bestMoveUci || moveUci,
    pvSan,
    facts,
  };
}
