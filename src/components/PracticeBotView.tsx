"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Chess, type Color, type PieceSymbol } from "chess.js";
import {
  BarChart3,
  Bot,
  Clock,
  Flag,
  Lightbulb,
  Loader2,
  MessageSquare,
  RotateCcw,
  Swords,
  Undo2,
  Volume2,
} from "lucide-react";
import { BotAvatar } from "@/components/BotAvatar";
import { ChessBoard } from "@/components/ChessBoard";
import type { IncomingGameForReview } from "@/components/GameReviewView";
import { PipoMascot } from "@/components/PipoMascot";
import { BOT_PERSONAS } from "@/data/curriculum";
import { speakIndonesian } from "@/lib/audio-manager";
import { evaluateBoardStatic } from "@/lib/chess-engine";
import { createPausableClock } from "@/lib/main-thread";
import { createRollingChess } from "@/lib/rolling-chess";
import { playChessSound } from "@/lib/sounds";
import {
  analyzeStudentMoveWithStockfish,
  evaluateWithStockfish,
  pickStockfishBotMove,
} from "@/lib/stockfish-client";
import { useSsci } from "@/lib/store";
import type {
  BoardArrow,
  BotPersona,
  BotTier,
  MoveAnalysis,
  MoveClassification,
  PipoMood,
  PracticeDrill,
} from "@/types/ssci";

interface PracticeBotViewProps {
  initialDrillId?: string | null;
  onClearInitial?: () => void;
  onAnalyzeGame?: (game: IncomingGameForReview) => void;
}

interface AiCoachReply {
  headline: string;
  explanation: string;
  tip: string;
  provider: string;
  quota?: { used: number; limit: number; remaining: number };
}

type ClockPresetId = "none" | "10+0" | "10+5" | "5+3";

const CLOCK_PRESETS: Record<
  ClockPresetId,
  { label: string; baseSec: number; incSec: number }
> = {
  none: { label: "Tanpa Waktu", baseSec: 0, incSec: 0 },
  "10+0": { label: "10+0", baseSec: 600, incSec: 0 },
  "10+5": { label: "10+5", baseSec: 600, incSec: 5 },
  "5+3": { label: "5+3", baseSec: 300, incSec: 3 },
};

const START_FEN =
  "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

/** Safe stand-in when the workspace has no drills yet, so the view renders an empty state. */
const EMPTY_DRILL: PracticeDrill = {
  id: "no-drill",
  title: "Belum ada drill",
  category: "Taktik",
  description: "Tambahkan drill dari Editor Kurikum untuk memulai latihan.",
  fen: START_FEN,
  orientation: "white",
  goalText: "",
  recommendedBotId: BOT_PERSONAS[0]?.id ?? "",
  xpReward: 0,
};

const PIECE_VALUES: Record<PieceSymbol, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

const PIECE_GLYPH_WHITE: Record<Exclude<PieceSymbol, "k">, string> = {
  q: "♕",
  r: "♖",
  b: "♗",
  n: "♘",
  p: "♙",
};

const PIECE_GLYPH_BLACK: Record<Exclude<PieceSymbol, "k">, string> = {
  q: "♛",
  r: "♜",
  b: "♝",
  n: "♞",
  p: "♟",
};

const INITIAL_COUNTS: Record<Exclude<PieceSymbol, "k">, number> = {
  q: 1,
  r: 2,
  b: 2,
  n: 2,
  p: 8,
};

function computeMaterialAndCaptures(startFen: string, currentFen: string) {
  const countPieces = (f: string) => {
    const out: Record<"w" | "b", Record<Exclude<PieceSymbol, "k">, number>> = {
      w: { q: 0, r: 0, b: 0, n: 0, p: 0 },
      b: { q: 0, r: 0, b: 0, n: 0, p: 0 },
    };
    try {
      const c = new Chess(f);
      for (const row of c.board()) {
        for (const sq of row) {
          if (sq && sq.type !== "k") {
            out[sq.color][sq.type]++;
          }
        }
      }
    } catch {
      return out;
    }
    return out;
  };

  const base = startFen === START_FEN
    ? { w: { ...INITIAL_COUNTS }, b: { ...INITIAL_COUNTS } }
    : countPieces(startFen);
  const cur = countPieces(currentFen);

  const order: Array<Exclude<PieceSymbol, "k">> = ["q", "r", "b", "n", "p"];
  const capturedByWhite: Array<Exclude<PieceSymbol, "k">> = [];
  const capturedByBlack: Array<Exclude<PieceSymbol, "k">> = [];

  for (const t of order) {
    const lostBlack = Math.max(0, base.b[t] - cur.b[t]);
    for (let i = 0; i < lostBlack; i++) capturedByWhite.push(t);
    const lostWhite = Math.max(0, base.w[t] - cur.w[t]);
    for (let i = 0; i < lostWhite; i++) capturedByBlack.push(t);
  }

  let whiteMat = 0;
  let blackMat = 0;
  for (const t of order) {
    whiteMat += cur.w[t] * PIECE_VALUES[t];
    blackMat += cur.b[t] * PIECE_VALUES[t];
  }

  return {
    capturedByWhite,
    capturedByBlack,
    whiteDiff: whiteMat - blackMat,
  };
}

function formatClock(sec: number): string {
  const clamped = Math.max(0, sec);
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

const CLASS_BADGE_STYLE: Record<MoveClassification, string> = {
  "Langkah Terbaik": "bg-emerald-50 text-emerald-700 border-emerald-200",
  "Langkah Bagus": "bg-sky-50 text-sky-700 border-sky-200",
  "Kurang Tepat": "bg-amber-50 text-amber-800 border-amber-200",
  Kesalahan: "bg-rose-50 text-rose-800 border-rose-200",
  Blunder: "bg-[#c04954] text-white border-[#c04954]",
};

export function PracticeBotView({
  initialDrillId,
  onClearInitial,
  onAnalyzeGame,
}: PracticeBotViewProps) {
  const {
    drills,
    activeStudent,
    soundMuted,
    ttsEnabled,
    boardTheme,
    completeDrill,
    recordSparringWin,
    syncAiQuotaFromServer,
  } = useSsci();

  const [mode, setMode] = useState<"drill" | "sparring">("drill");
  const firstDrill = drills[0] ?? EMPTY_DRILL;
  const [selectedDrill, setSelectedDrill] = useState<PracticeDrill>(firstDrill);
  useEffect(() => {
    // Pick the first real drill as soon as one exists (fresh workspace or later admin import).
    if (drills.length > 0 && selectedDrill.id === EMPTY_DRILL.id) setSelectedDrill(drills[0]);
  }, [drills, selectedDrill]);
  const [selectedBot, setSelectedBot] = useState<BotPersona>(BOT_PERSONAS[1]);
  const [botTierFilter, setBotTierFilter] = useState<"all" | BotTier>("all");
  const [playerColor, setPlayerColor] = useState<Color>("w");
  const [showEvalBar, setShowEvalBar] = useState(true);
  const [clockPreset, setClockPreset] = useState<ClockPresetId>("none");

  const [whiteClockSec, setWhiteClockSec] = useState(0);
  const [blackClockSec, setBlackClockSec] = useState(0);

  const [fenHistory, setFenHistory] = useState<string[]>([firstDrill.fen]);
  const [sanMoveLog, setSanMoveLog] = useState<string[]>([]);
  const [fen, setFen] = useState<string>(firstDrill.fen);
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(
    null
  );
  const [evalCp, setEvalCp] = useState<number>(0);
  const [hintArrow, setHintArrow] = useState<BoardArrow | null>(null);
  const [hintLoading, setHintLoading] = useState(false);
  const [botThinking, setBotThinking] = useState(false);
  const [analyzingMove, setAnalyzingMove] = useState(false);
  const [engineBadge, setEngineBadge] = useState("Stockfish WASM");
  const [moveHistory, setMoveHistory] = useState<MoveAnalysis[]>([]);
  const [latestAnalysis, setLatestAnalysis] = useState<MoveAnalysis | null>(
    null
  );
  const [gameOverText, setGameOverText] = useState<string | null>(null);

  const [aiReply, setAiReply] = useState<AiCoachReply | null>(null);
  const [aiLoading, setAiLoading] = useState(false);

  // Race-condition protection when rapidly switching bots/drills/colors/reset
  const sessionTokenRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const gameOverRef = useRef(false);
  const rollingRef = useRef(createRollingChess(firstDrill.fen));

  const cancelInFlight = useCallback(() => {
    sessionTokenRef.current += 1;
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    const controller = new AbortController();
    abortRef.current = controller;
    return { token: sessionTokenRef.current, signal: controller.signal };
  }, []);

  useEffect(() => {
    return () => {
      sessionTokenRef.current += 1;
      abortRef.current?.abort();
    };
  }, []);

  const checkEndgame = useCallback(
    (
      replayChess: Chess,
      activeColor: Color,
      activeMode: "drill" | "sparring",
      drill: PracticeDrill,
      bot: BotPersona
    ): string | null => {
      if (replayChess.isCheckmate()) {
        const winnerColor = replayChess.turn() === "w" ? "b" : "w";
        if (winnerColor === activeColor) {
          playChessSound("victory", soundMuted);
          if (activeMode === "drill") {
            completeDrill(drill.id, drill.xpReward);
          } else {
            recordSparringWin(bot.id, 30);
          }
          return "SKAKMAT! Kamu Menang!";
        }
        return `Skakmat — ${bot.name} menang kali ini. Yuk review bareng Pipo!`;
      }
      if (replayChess.isStalemate())
        return "Seri — Pat (Stalemate / Pasal 5.2.1 FIDE)! Lawan tidak sedang Skak tapi tidak punya langkah legal.";
      if (replayChess.isInsufficientMaterial())
        return "Seri — Materi Tidak Cukup (Pasal 5.2.2 FIDE)! Buah yang tersisa tidak mungkin menghasilkan Skakmat.";
      if (replayChess.isThreefoldRepetition())
        return "Seri — Pengulangan Posisi 3 Kali (Threefold Repetition FIDE).";
      if (replayChess.isDraw())
        return "Permainan berakhir Seri (Remis / Aturan 50 Langkah FIDE).";
      return null;
    },
    [completeDrill, recordSparringWin, soundMuted]
  );

  const runBotMove = useCallback(
    (opts: {
      baseStartFen: string;
      currentFen: string;
      currentSans: string[];
      bot: BotPersona;
      activeColor: Color;
      activeMode: "drill" | "sparring";
      drill: PracticeDrill;
      token: number;
      signal: AbortSignal;
      preset: ClockPresetId;
    }) => {
      setBotThinking(true);
      pickStockfishBotMove(opts.currentFen, opts.bot, opts.signal)
        .then(({ move: botMove, evalWhiteCp, engineName }) => {
          if (sessionTokenRef.current !== opts.token || opts.signal.aborted) {
            return;
          }
          setEngineBadge(engineName);
          if (botMove) {
            const c2 = new Chess(opts.currentFen);
            const applied = c2.move(botMove);
            const nextFen = c2.fen();
            const nextSans = [...opts.currentSans, applied.san];
            setFen(nextFen);
            setFenHistory((prev) => [...prev, nextFen]);
            setSanMoveLog(nextSans);
            setLastMove({ from: botMove.from, to: botMove.to });
            setEvalCp(evalWhiteCp || evaluateBoardStatic(c2));

            // Apply increment to bot clock in sparring
            const inc = CLOCK_PRESETS[opts.preset].incSec;
            if (opts.activeMode === "sparring" && inc > 0) {
              if (opts.activeColor === "w") {
                setBlackClockSec((s) => s + inc);
              } else {
                setWhiteClockSec((s) => s + inc);
              }
            }

            playChessSound(
              c2.inCheck() ? "check" : applied.captured ? "capture" : "move",
              soundMuted
            );

            const replay = rollingRef.current.sync(nextSans);
            const end2 = checkEndgame(
              replay,
              opts.activeColor,
              opts.activeMode,
              opts.drill,
              opts.bot
            );
            if (end2) {
              gameOverRef.current = true;
              setGameOverText(end2);
            }
          }
        })
        .catch(() => {
          // Aborted or cancelled when switching session
        })
        .finally(() => {
          if (sessionTokenRef.current === opts.token) {
            setBotThinking(false);
          }
        });
    },
    [checkEndgame, soundMuted]
  );

  const startSession = useCallback(
    (
      nextMode: "drill" | "sparring",
      drill: PracticeDrill,
      bot: BotPersona,
      color: Color,
      nextPreset: ClockPresetId = clockPreset
    ) => {
      const { token, signal } = cancelInFlight();
      const startFen = nextMode === "drill" ? drill.fen : START_FEN;
      rollingRef.current = createRollingChess(startFen);
      gameOverRef.current = false;
      const startColor =
        nextMode === "drill" ? (drill.orientation === "white" ? "w" : "b") : color;
      const baseSec =
        nextMode === "sparring" ? CLOCK_PRESETS[nextPreset].baseSec : 0;

      setMode(nextMode);
      setSelectedDrill(drill);
      setSelectedBot(bot);
      setPlayerColor(startColor);
      setClockPreset(nextPreset);
      setWhiteClockSec(baseSec);
      setBlackClockSec(baseSec);
      setFen(startFen);
      setFenHistory([startFen]);
      setSanMoveLog([]);
      setLastMove(null);
      setHintArrow(null);
      setHintLoading(false);
      setAnalyzingMove(false);
      setBotThinking(false);
      setMoveHistory([]);
      setLatestAnalysis(null);
      setGameOverText(null);
      setAiReply(null);
      setEvalCp(evaluateBoardStatic(new Chess(startFen)));

      const startTurn = new Chess(startFen).turn();
      if (startTurn !== startColor) {
        runBotMove({
          baseStartFen: startFen,
          currentFen: startFen,
          currentSans: [],
          bot,
          activeColor: startColor,
          activeMode: nextMode,
          drill,
          token,
          signal,
          preset: nextPreset,
        });
      }
    },
    [cancelInFlight, clockPreset, runBotMove]
  );

  // Live chess clock tick during sparring with active clock preset
  const clockActive =
    mode === "sparring" &&
    clockPreset !== "none" &&
    !gameOverText &&
    sanMoveLog.length > 0;

  useEffect(() => {
    if (!clockActive) return;
    const turn = new Chess(fen).turn();
    const clock = createPausableClock(() => {
      if (turn === "w") {
        setWhiteClockSec((s) => (s <= 1 ? 0 : s - 1));
      } else {
        setBlackClockSec((s) => (s <= 1 ? 0 : s - 1));
      }
    });
    clock.start();
    const onVis = () => clock.syncVisibility();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clock.stop();
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [clockActive, fen]);

  useEffect(() => {
    if (!clockActive || gameOverRef.current) return;
    const turn = new Chess(fen).turn();
    const expired = turn === "w" ? whiteClockSec <= 0 : blackClockSec <= 0;
    if (!expired) return;
    gameOverRef.current = true;
    cancelInFlight();
    setBotThinking(false);
    const playerFlagged =
      (turn === "w" && playerColor === "w") || (turn === "b" && playerColor === "b");
    if (playerFlagged) {
      setGameOverText(
        `Waktu habis! ${selectedBot.name} menang karena bendera jatuh.`
      );
    } else {
      playChessSound("victory", soundMuted);
      recordSparringWin(selectedBot.id, 30);
      setGameOverText(`Waktu ${selectedBot.name} habis! Kamu Menang!`);
    }
  }, [
    blackClockSec,
    cancelInFlight,
    clockActive,
    fen,
    playerColor,
    recordSparringWin,
    selectedBot.id,
    selectedBot.name,
    soundMuted,
    whiteClockSec,
  ]);

  useEffect(() => {
    if (initialDrillId) {
      const found = drills.find((d) => d.id === initialDrillId);
      if (found) {
        const recBot =
          BOT_PERSONAS.find((b) => b.id === found.recommendedBotId) ??
          BOT_PERSONAS[1];
        startSession("drill", found, recBot, "w");
      }
      onClearInitial?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialDrillId]);

  const pipoMood: PipoMood = useMemo(() => {
    if (gameOverText?.includes("Menang")) return "celebrate";
    if (!latestAnalysis) return "happy";
    if (
      latestAnalysis.classification === "Blunder" ||
      latestAnalysis.classification === "Kesalahan"
    ) {
      return "alert";
    }
    if (latestAnalysis.classification === "Langkah Terbaik") return "celebrate";
    return "happy";
  }, [latestAnalysis, gameOverText]);

  const material = useMemo(
    () => computeMaterialAndCaptures(fenHistory[0] ?? START_FEN, fen),
    [fenHistory, fen]
  );

  // Pair full SAN move log into 2-column notation (Putih & Hitam)
  const movePairs = useMemo(() => {
    const startFen = fenHistory[0] ?? START_FEN;
    const parts = startFen.split(" ");
    const startsBlack = parts[1] === "b";
    const startMoveNum = Math.max(1, Number(parts[5]) || 1);

    const rows: Array<{ moveNum: number; white: string; black: string }> = [];
    let idx = 0;
    let moveNum = startMoveNum;

    if (startsBlack && sanMoveLog.length > 0) {
      rows.push({ moveNum, white: "…", black: sanMoveLog[0] });
      idx = 1;
      moveNum += 1;
    }

    while (idx < sanMoveLog.length) {
      rows.push({
        moveNum,
        white: sanMoveLog[idx] ?? "",
        black: sanMoveLog[idx + 1] ?? "",
      });
      idx += 2;
      moveNum += 1;
    }
    return rows;
  }, [fenHistory, sanMoveLog]);

  function handleStudentMove(from: string, to: string, promotion?: PieceSymbol) {
    if (botThinking || gameOverText) return false;
    const chess = new Chess(fen);
    if (chess.turn() !== playerColor) return false;

    const uci = `${from}${to}${promotion ?? ""}`;
    const move = chess.move({ from, to, promotion });
    if (!move) return false;

    const startFen = fenHistory[0] ?? START_FEN;
    const fenBefore = fen;
    const fenAfter = chess.fen();
    const nextSans = [...sanMoveLog, move.san];
    const token = sessionTokenRef.current;
    const signal = abortRef.current?.signal ?? new AbortController().signal;
    const analysisIndex = moveHistory.length;

    setAiReply(null);
    setHintArrow(null);
    setFen(fenAfter);
    setFenHistory((prev) => [...prev, fenAfter]);
    setSanMoveLog(nextSans);
    setLastMove({ from, to });

    // Apply clock increment to player
    const inc = CLOCK_PRESETS[clockPreset].incSec;
    if (mode === "sparring" && inc > 0) {
      if (playerColor === "w") setWhiteClockSec((s) => s + inc);
      else setBlackClockSec((s) => s + inc);
    }

    // Optimistic placeholder while Stockfish analyzes student move
    const staticCp = evaluateBoardStatic(chess);
    setEvalCp(staticCp);
    setAnalyzingMove(true);

    analyzeStudentMoveWithStockfish(fenBefore, uci, playerColor, 10, signal)
      .then((analysis) => {
        if (sessionTokenRef.current !== token || signal.aborted) return;
        setLatestAnalysis(analysis);
        setMoveHistory((prev) => {
          const copy = [...prev];
          if (analysisIndex < copy.length) {
            copy[analysisIndex] = analysis;
          } else {
            copy.push(analysis);
          }
          return copy;
        });
        setEvalCp(analysis.evalAfterCp);
      })
      .catch(() => {
        // cancelled
      })
      .finally(() => {
        if (sessionTokenRef.current === token) {
          setAnalyzingMove(false);
        }
      });

    playChessSound(
      chess.inCheck() ? "check" : move.captured ? "capture" : "move",
      soundMuted
    );

    const replay = rollingRef.current.sync(nextSans);
    const endStatus = checkEndgame(
      replay,
      playerColor,
      mode,
      selectedDrill,
      selectedBot
    );
    if (endStatus) {
      gameOverRef.current = true;
      setGameOverText(endStatus);
      return true;
    }

    runBotMove({
      baseStartFen: startFen,
      currentFen: fenAfter,
      currentSans: nextSans,
      bot: selectedBot,
      activeColor: playerColor,
      activeMode: mode,
      drill: selectedDrill,
      token,
      signal,
      preset: clockPreset,
    });

    return true;
  }

  function handleUndo() {
    if (fenHistory.length < 2) return;
    const { token, signal } = cancelInFlight();
    setBotThinking(false);
    setAnalyzingMove(false);

    const startFen = fenHistory[0] ?? START_FEN;
    const currentTurn = new Chess(fen).turn();
    // If it's currently player's turn and at least 2 plies exist, pop bot + player move; else pop 1 ply
    const popCount =
      fenHistory.length >= 3 && currentTurn === playerColor ? 2 : 1;

    const nextHist = fenHistory.slice(
      0,
      Math.max(1, fenHistory.length - popCount)
    );
    const nextSans = sanMoveLog.slice(
      0,
      Math.max(0, sanMoveLog.length - popCount)
    );
    const prevFen = nextHist[nextHist.length - 1];

    // Count how many player moves remain in nextSans
    const startTurn = new Chess(startFen).turn();
    let remainingPlayerMoves = 0;
    for (let i = 0; i < nextSans.length; i++) {
      const mover: Color =
        i % 2 === 0 ? startTurn : startTurn === "w" ? "b" : "w";
      if (mover === playerColor) remainingPlayerMoves++;
    }
    const nextMoveHistory = moveHistory.slice(0, remainingPlayerMoves);

    setFenHistory(nextHist);
    setSanMoveLog(nextSans);
    setMoveHistory(nextMoveHistory);
    setLatestAnalysis(nextMoveHistory[nextMoveHistory.length - 1] ?? null);
    setFen(prevFen);
    setLastMove(null);
    setGameOverText(null);
    setHintArrow(null);
    setAiReply(null);
    setEvalCp(evaluateBoardStatic(new Chess(prevFen)));

    // If undo leaves opponent to move (e.g., player plays Black and undid back to move 1), trigger bot!
    const prevTurn = new Chess(prevFen).turn();
    if (prevTurn !== playerColor) {
      runBotMove({
        baseStartFen: startFen,
        currentFen: prevFen,
        currentSans: nextSans,
        bot: selectedBot,
        activeColor: playerColor,
        activeMode: mode,
        drill: selectedDrill,
        token,
        signal,
        preset: clockPreset,
      });
    }
  }

  async function handleHint() {
    if (botThinking || gameOverText || hintLoading) return;
    const token = sessionTokenRef.current;
    const signal = abortRef.current?.signal;
    setHintLoading(true);
    try {
      const res = await evaluateWithStockfish(fen, 12, { signal });
      if (sessionTokenRef.current !== token) return;
      setEngineBadge(res.engineName);
      if (res.bestMoveUci && res.bestMoveUci.length >= 4) {
        setHintArrow({
          from: res.bestMoveUci.slice(0, 2),
          to: res.bestMoveUci.slice(2, 4),
          color: "green",
        });
        setEvalCp(res.evalWhiteCp);
      }
    } catch {
      // cancelled
    } finally {
      if (sessionTokenRef.current === token) {
        setHintLoading(false);
      }
    }
  }

  async function askAiCoach(askMode: "move" | "summary") {
    if (aiLoading) return;
    setAiLoading(true);
    try {
      const res = await fetch("/api/ai-coach", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: askMode,
          studentName: activeStudent.name,
          analysis: latestAnalysis ?? undefined,
          history: moveHistory,
          gameResultText: gameOverText ?? undefined,
        }),
      });
      const data = (await res.json().catch(() => null)) as AiCoachReply | null;
      if (data?.quota) {
        syncAiQuotaFromServer(data.quota.used, data.quota.limit);
      }
      if (res.status === 429) {
        const lim = data?.quota?.limit ?? activeStudent.aiCoachDailyLimit;
        setAiReply({
          headline: "Kuota AI Coach Hari Ini Sudah Habis",
          explanation: `Kamu sudah menggunakan seluruh kuota penjelasan Coach Pipo hari ini (${lim}/${lim}). Kuota akan terisi ulang otomatis besok (WIB)!`,
          tip: "Kamu tetap bisa memakai Eval Bar, Hint Terbaik Stockfish, dan analisis partai gratis tanpa batas.",
          provider: "quota-limit",
        });
        return;
      }
      if (!res.ok || !data?.headline) {
        // A failed request must not be rendered as an empty coaching card.
        setAiReply({
          headline: "Coach Pipo Sedang Istirahat",
          explanation:
            "Layanan Coach Pipo sedang terganggu. Coba lagi beberapa saat, ya.",
          tip: "Sementara itu, perhatikan langkah terbaik dari tombol Hint.",
          provider: "fallback",
        });
        return;
      }
      setAiReply(data);
    } catch {
      setAiReply({
        headline: "Koneksi Coach Pipo Terganggu",
        explanation:
          "Coba klik sekali lagi untuk mendapatkan penjelasan taktik.",
        tip: "Sementara itu, perhatikan langkah terbaik dari tombol Hint.",
        provider: "fallback",
      });
    } finally {
      setAiLoading(false);
    }
  }

  const quotaRemaining = Math.max(
    0,
    activeStudent.aiCoachDailyLimit - activeStudent.aiCoachQuotaUsedToday
  );

  const opponentCaptures =
    playerColor === "w" ? material.capturedByBlack : material.capturedByWhite;
  const playerCaptures =
    playerColor === "w" ? material.capturedByWhite : material.capturedByBlack;
  const oppAdvantage =
    playerColor === "w" ? -material.whiteDiff : material.whiteDiff;
  const playerAdvantage =
    playerColor === "w" ? material.whiteDiff : -material.whiteDiff;

  const opponentClock = playerColor === "w" ? blackClockSec : whiteClockSec;
  const playerClock = playerColor === "w" ? whiteClockSec : blackClockSec;
  const currentTurn = useMemo(() => {
    try {
      return new Chess(fen).turn();
    } catch {
      return "w" as Color;
    }
  }, [fen]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 border-b border-[#e4dfd8] pb-5 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-[#161b26] sm:text-3xl">
            Sparring Bot &amp; Coach Pipo
          </h1>
          <p className="mt-1 text-sm text-[#525b6c]">
            Latih posisi drill atau sparring melawan {BOT_PERSONAS.length} karakter GM &amp; Streamer ({engineBadge}) dari Pipo Junior 400 hingga GM Magnus Carlsen 2882.
          </p>
        </div>

        <div className="flex rounded-md border border-[#cfc8be] bg-white p-0.5">
          <button
            type="button"
            onClick={() =>
              startSession("drill", selectedDrill, selectedBot, "w")
            }
            className={`inline-flex items-center gap-1.5 rounded px-3.5 py-2 text-xs font-semibold transition-colors ${
              mode === "drill"
                ? "bg-[#c04954] text-white"
                : "text-[#525b6c] hover:text-[#161b26]"
            }`}
          >
            <Swords className="h-3.5 w-3.5" />
            Drill Skenario
          </button>
          <button
            type="button"
            onClick={() =>
              startSession("sparring", selectedDrill, selectedBot, playerColor)
            }
            className={`inline-flex items-center gap-1.5 rounded px-3.5 py-2 text-xs font-semibold transition-colors ${
              mode === "sparring"
                ? "bg-[#c04954] text-white"
                : "text-[#525b6c] hover:text-[#161b26]"
            }`}
          >
            <Bot className="h-3.5 w-3.5" />
            Sparring Bebas
          </button>
        </div>
      </div>

      {/* Mode Selector Strip */}
      {mode === "drill" ? (
        <div className="flex flex-wrap gap-2">
          {drills.map((d) => (
            <button
              key={d.id}
              type="button"
              onClick={() => {
                const bot =
                  BOT_PERSONAS.find((b) => b.id === d.recommendedBotId) ??
                  selectedBot;
                startSession("drill", d, bot, "w");
              }}
              className={`rounded-md border px-3.5 py-2 text-left text-xs transition-colors ${
                selectedDrill.id === d.id
                  ? "border-[#c04954] bg-[#c04954] text-white"
                  : "border-[#cfc8be] bg-white text-[#161b26] hover:bg-[#f1ede8]"
              }`}
            >
              <span className="block font-semibold">{d.title}</span>
              <span
                className={`text-xs tabular-nums ${
                  selectedDrill.id === d.id ? "text-white/90" : "text-[#667085]"
                }`}
              >
                {d.category} · +{d.xpReward} XP
              </span>
            </button>
          ))}
        </div>
      ) : (
        <div className="space-y-3">
          {/* Tier Filter Pills */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "all", label: `Semua Lawan (${BOT_PERSONAS.length})` },
                { id: "streamer", label: "Pemula & Streamer (400–1500)" },
                { id: "master", label: "Master & Kreator (1850–2420)" },
                { id: "supergm", label: "Super GM (2800–2882)" },
              ] as const
            ).map((tf) => (
              <button
                key={tf.id}
                type="button"
                onClick={() => setBotTierFilter(tf.id)}
                className={`rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  botTierFilter === tf.id
                    ? "border-[#161b26] bg-[#161b26] text-white"
                    : "border-[#cfc8be] bg-white text-[#525b6c] hover:bg-[#f1ede8]"
                }`}
              >
                {tf.label}
              </button>
            ))}
          </div>

          {/* Character Card Gallery */}
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
            {BOT_PERSONAS.filter(
              (b) => botTierFilter === "all" || b.tier === botTierFilter
            ).map((b) => {
              const active = selectedBot.id === b.id;
              const wins = activeStudent.sparringWins?.[b.id] ?? 0;
              return (
                <button
                  key={b.id}
                  type="button"
                  onClick={() =>
                    startSession("sparring", selectedDrill, b, playerColor)
                  }
                  className={`flex items-start gap-2.5 rounded-xl border p-2.5 text-left transition-colors ${
                    active
                      ? "border-[#c04954] bg-[#fdf2f3]"
                      : "border-[#e4dfd8] bg-white hover:border-[#c04954]/60 hover:bg-[#faf8f5]"
                  }`}
                >
                  <BotAvatar
                    avatarKey={b.avatarKey}
                    accentColor={b.accentColor}
                    size={42}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1">
                      <p className="truncate text-xs font-extrabold text-[#161b26]">
                        {b.name}
                      </p>
                    </div>
                    <p className="text-xs font-bold text-[#a4343f] tabular-nums">
                      {b.titleBadge} · {b.elo}
                    </p>
                    <p className="mt-0.5 truncate text-xs text-[#667085]">
                      {b.playStyle}
                    </p>
                    {wins > 0 && (
                      <span className="mt-1 inline-block rounded-full border border-[#bfe6d2] bg-[#edf8f2] px-2 py-0.5 text-xs font-bold text-[#176644] tabular-nums">
                        Menang {wins}x
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1.5 rounded-md border border-[#e4dfd8] bg-white px-2.5 py-1.5 text-xs">
              <Clock className="h-3.5 w-3.5 text-[#525b6c]" />
              <span className="font-semibold text-[#525b6c]">Jam Catur:</span>
              {(Object.keys(CLOCK_PRESETS) as ClockPresetId[]).map((id) => (
                <button
                  key={id}
                  type="button"
                  onClick={() =>
                    startSession(
                      "sparring",
                      selectedDrill,
                      selectedBot,
                      playerColor,
                      id
                    )
                  }
                  className={`rounded px-2 py-0.5 text-xs font-semibold transition-colors ${
                    clockPreset === id
                      ? "bg-[#161b26] text-white"
                      : "text-[#525b6c] hover:bg-[#f1ede8]"
                  }`}
                >
                  {CLOCK_PRESETS[id].label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() =>
                startSession(
                  "sparring",
                  selectedDrill,
                  selectedBot,
                  playerColor === "w" ? "b" : "w"
                )
              }
              className="ml-auto rounded-md border border-[#cfc8be] bg-white px-3.5 py-2 text-xs font-semibold text-[#161b26] transition-colors hover:bg-[#f1ede8]"
            >
              Main sebagai: {playerColor === "w" ? "Putih" : "Hitam"} (Tukar)
            </button>
          </div>
        </div>
      )}

      {/* Workspace */}
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(300px,510px)_1fr]">
        <div className="space-y-2.5">
          {/* Opponent Bar + Avatar + Captures + Clock */}
          <div className="flex items-center justify-between gap-2 rounded-xl border border-[#e4dfd8] bg-white px-4 py-2.5">
            <div className="flex min-w-0 items-center gap-3">
              <BotAvatar
                avatarKey={selectedBot.avatarKey}
                accentColor={selectedBot.accentColor}
                size={42}
              />
              <div className="min-w-0">
                <p className="truncate text-sm font-bold leading-tight text-[#161b26]">
                  {selectedBot.name}{" "}
                  <span className="ml-1 font-mono text-xs font-semibold text-[#a4343f] tabular-nums">
                    {selectedBot.titleBadge} · ELO {selectedBot.elo}
                  </span>
                </p>
                <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-[#667085]">
                  <span>
                    {botThinking ? "Sedang menghitung langkah..." : selectedBot.tagline}
                  </span>
                  {opponentCaptures.length > 0 && (
                    <span className="font-mono text-sm leading-none text-[#161b26]">
                      {opponentCaptures
                        .map((p) =>
                          playerColor === "w"
                            ? PIECE_GLYPH_WHITE[p]
                            : PIECE_GLYPH_BLACK[p]
                        )
                        .join("")}
                    </span>
                  )}
                  {oppAdvantage > 0 && (
                    <span className="rounded bg-[#f1ede8] px-1.5 py-0.5 font-mono text-xs font-bold text-[#161b26] tabular-nums">
                      +{oppAdvantage}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-3">
              {mode === "sparring" && clockPreset !== "none" && (
                <span
                  className={`rounded-md border px-2.5 py-1 font-mono text-sm font-extrabold tabular-nums ${
                    currentTurn !== playerColor && !gameOverText
                      ? "border-[#161b26] bg-[#161b26] text-white"
                      : "border-[#e4dfd8] bg-[#faf8f5] text-[#525b6c]"
                  }`}
                >
                  {formatClock(opponentClock)}
                </span>
              )}
              <label
                htmlFor="bot-eval-bar-toggle"
                className="flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-[#525b6c]"
              >
                <input
                  id="bot-eval-bar-toggle"
                  type="checkbox"
                  checked={showEvalBar}
                  onChange={(e) => setShowEvalBar(e.target.checked)}
                  className="accent-[#c04954]"
                />
                Eval Bar
              </label>
            </div>
          </div>

          <ChessBoard
            fen={fen}
            orientation={playerColor === "w" ? "white" : "black"}
            boardTheme={boardTheme}
            interactive={!botThinking && !gameOverText}
            allowedColor={playerColor}
            arrows={hintArrow ? [hintArrow] : []}
            lastMove={lastMove}
            evalCp={evalCp}
            showEvalBar={showEvalBar}
            onMove={handleStudentMove}
            sizeClass="w-full max-w-[510px]"
          />

          {/* Player Bar + Captures + Clock */}
          <div className="flex items-center justify-between gap-2 rounded-xl border border-[#e4dfd8] bg-white px-4 py-2">
            <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs">
              <span className="font-bold text-[#161b26]">
                {activeStudent.name} ({playerColor === "w" ? "Putih" : "Hitam"})
              </span>
              {playerCaptures.length > 0 && (
                <span className="font-mono text-sm leading-none text-[#161b26]">
                  {playerCaptures
                    .map((p) =>
                      playerColor === "w"
                        ? PIECE_GLYPH_BLACK[p]
                        : PIECE_GLYPH_WHITE[p]
                    )
                    .join("")}
                </span>
              )}
              {playerAdvantage > 0 && (
                <span className="rounded bg-emerald-50 px-1.5 py-0.5 font-mono text-xs font-bold text-emerald-800 tabular-nums">
                  +{playerAdvantage}
                </span>
              )}
            </div>
            {mode === "sparring" && clockPreset !== "none" && (
              <span
                className={`rounded-md border px-2.5 py-1 font-mono text-sm font-extrabold tabular-nums ${
                  currentTurn === playerColor && !gameOverText
                    ? playerClock <= 30
                      ? "border-[#c04954] bg-[#c04954] text-white"
                      : "border-[#161b26] bg-[#161b26] text-white"
                    : "border-[#e4dfd8] bg-[#faf8f5] text-[#525b6c]"
                }`}
              >
                {formatClock(playerClock)}
              </span>
            )}
          </div>

          {/* Board Action Bar */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleHint}
              disabled={botThinking || hintLoading || Boolean(gameOverText)}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md bg-[#c04954] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#a73a44] disabled:opacity-50"
            >
              {hintLoading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Lightbulb className="h-4 w-4" />
              )}
              {hintLoading ? "Menghitung..." : "Hint Terbaik"}
            </button>
            <button
              type="button"
              onClick={handleUndo}
              disabled={fenHistory.length < 2}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-[#cfc8be] bg-white px-3.5 py-2 text-xs font-semibold text-[#161b26] transition-colors hover:bg-[#f1ede8] disabled:opacity-40"
            >
              <Undo2 className="h-4 w-4" />
              Undo
            </button>
            <button
              type="button"
              onClick={() =>
                startSession(mode, selectedDrill, selectedBot, playerColor)
              }
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-[#cfc8be] bg-white px-3.5 py-2 text-xs font-semibold text-[#525b6c] transition-colors hover:bg-[#f1ede8]"
            >
              <RotateCcw className="h-4 w-4" />
              Ulangi
            </button>
            {!gameOverText && sanMoveLog.length >= 2 && (
              <button
                type="button"
                onClick={() => {
                  cancelInFlight();
                  setBotThinking(false);
                  setGameOverText("Latihan diakhiri lebih awal untuk evaluasi.");
                }}
                className="ml-auto inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-[#f3cfd3] bg-[#fdf2f3] px-3.5 py-2 text-xs font-semibold text-[#a4343f] transition-colors hover:bg-[#f9e1e4]"
              >
                <Flag className="h-3.5 w-3.5" />
                Selesai &amp; Review
              </button>
            )}
          </div>
        </div>

        {/* Right Column: Goal + Live Move Evaluation + AI Coach Pipo + 2-Col Notation */}
        <div className="space-y-4">
          {mode === "drill" && drills.length > 0 && (
            <div className="rounded-xl border border-[#f3cfd3] bg-[#fdf2f3] p-4">
              <p className="text-xs font-semibold text-[#a4343f]">
                Target Drill · {selectedDrill.category}
              </p>
              <p className="mt-1 font-display text-base font-bold text-[#161b26]">
                {selectedDrill.title}
              </p>
              <p className="mt-1 text-sm text-[#525b6c]">
                {selectedDrill.goalText} {selectedDrill.description}
              </p>
            </div>
          )}
          {mode === "drill" && drills.length === 0 && (
            <div className="rounded-xl border border-[#e4dfd8] bg-white p-4 text-sm text-[#525b6c]">
              Belum ada drill latihan. Tambahkan drill dari Editor Kurikum untuk memulai latihan.
            </div>
          )}

          {gameOverText && (
            <div className="rounded-xl border border-[#c04954] bg-[#fdf2f3] p-5">
              <p className="font-display text-lg font-bold text-[#161b26]">
                {gameOverText}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                {onAnalyzeGame && sanMoveLog.length >= 2 && (
                  <button
                    type="button"
                    onClick={() => {
                      const startFen = fenHistory[0] ?? START_FEN;
                      const pgnChess = createRollingChess(startFen).sync(sanMoveLog);
                      if (startFen !== START_FEN) {
                        pgnChess.setHeader("SetUp", "1");
                        pgnChess.setHeader("FEN", startFen);
                      }
                      onAnalyzeGame({
                        pgn: pgnChess.pgn(),
                        opponentName: `${selectedBot.name} (ELO ${selectedBot.elo})`,
                        botLevel: selectedBot.elo,
                        playerColor: playerColor === "w" ? "white" : "black",
                        result: gameOverText.includes("Menang")
                          ? "win"
                          : gameOverText.includes("Seri")
                          ? "draw"
                          : "loss",
                        source: "bot",
                        autoStart: true,
                      });
                    }}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md bg-[#161b26] px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-[#2a3245]"
                  >
                    <BarChart3 className="h-4 w-4 text-[#fbbf24]" />
                    Analisis Partaiku Sekarang (Stockfish + Retry Blunder)
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => askAiCoach("summary")}
                  disabled={aiLoading}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md bg-[#c04954] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#a73a44] disabled:opacity-60"
                >
                  <MessageSquare className="h-4 w-4" />
                  {aiLoading
                    ? "Coach Pipo sedang menulis evaluasi..."
                    : "Ringkasan Cepat Coach Pipo"}
                </button>
              </div>
            </div>
          )}

          {/* AI Coach Pipo Panel */}
          <div className="rounded-xl border border-[#e4dfd8] bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e4dfd8] pb-3">
              <span className="text-sm font-bold text-[#161b26]">
                Evaluasi Coach Pipo
              </span>
              <span className="notation-chip">
                Kuota: {quotaRemaining}/{activeStudent.aiCoachDailyLimit}
              </span>
            </div>

            <div className="mt-4 flex items-start gap-3.5">
              <PipoMascot mood={pipoMood} size={58} className="shrink-0" />
              <div className="flex-1">
                {analyzingMove && (
                  <p className="mb-2 inline-flex items-center gap-1.5 text-xs font-semibold text-[#525b6c]">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-[#c04954]" />
                    Stockfish sedang mengevaluasi langkahmu...
                  </p>
                )}

                {latestAnalysis && (
                  <div className="mb-2.5 flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-md border px-2.5 py-0.5 font-mono text-xs font-semibold ${
                        CLASS_BADGE_STYLE[latestAnalysis.classification]
                      }`}
                    >
                      {latestAnalysis.moveSan} · {latestAnalysis.classification}
                    </span>
                    {latestAnalysis.bestMoveSan !== latestAnalysis.moveSan && (
                      <span className="text-xs text-[#525b6c]">
                        Terbaik:{" "}
                        <strong className="font-mono text-[#161b26]">
                          {latestAnalysis.bestMoveSan}
                        </strong>
                      </span>
                    )}
                  </div>
                )}

                {aiReply ? (
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-display text-base font-bold text-[#161b26]">
                        {aiReply.headline}
                      </h3>
                      <button
                        type="button"
                        disabled={!ttsEnabled}
                        onClick={() =>
                          speakIndonesian(
                            `${aiReply.headline}. ${aiReply.explanation}. ${aiReply.tip}`,
                            { muted: soundMuted }
                          )
                        }
                        className="inline-flex shrink-0 items-center gap-1 rounded border border-[#d8d2c9] bg-white px-2 py-1 text-xs font-semibold text-[#161b26] hover:bg-[#f1ede8] disabled:opacity-50"
                      >
                        <Volume2 className="h-3.5 w-3.5" />
                        Bacakan
                      </button>
                    </div>
                    <p className="text-sm leading-relaxed text-[#525b6c]">
                      {aiReply.explanation}
                    </p>
                    <p className="rounded-md border border-[#e4dfd8] bg-[#f7f5f2] px-3 py-2 text-xs font-semibold text-[#161b26]">
                      {aiReply.tip}
                    </p>
                    <p className="text-xs text-[#667085]">
                      Sumber:{" "}
                      {aiReply.provider === "gemini-2.5-flash"
                        ? "Gemini 2.5 Flash + Stockfish WASM"
                        : "Mesin Analisis Taktik Stockfish SSCI"}
                    </p>
                  </div>
                ) : latestAnalysis ? (
                  <div className="space-y-3">
                    <p className="text-sm text-[#525b6c]">
                      {latestAnalysis.facts[0]}
                    </p>
                    <button
                      type="button"
                      onClick={() => askAiCoach("move")}
                      disabled={aiLoading || analyzingMove}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md bg-[#c04954] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#a73a44] disabled:opacity-60"
                    >
                      <MessageSquare className="h-3.5 w-3.5" />
                      {aiLoading
                        ? "Pipo sedang menjelaskan..."
                        : `Tanya Pipo: Kenapa ${latestAnalysis.moveSan} ${latestAnalysis.classification}?`}
                    </button>
                  </div>
                ) : (
                  <p className="text-sm leading-relaxed text-[#525b6c]">
                    {selectedBot.greeting} Lakukan langkah pertamamu di papan — setiap langkah langsung dievaluasi Stockfish WASM dan bisa ditanyakan ke Pipo.
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* 2-Column FIDE Move Sheet + Evaluation Chips */}
          <div className="rounded-xl border border-[#e4dfd8] bg-white p-5 space-y-4">
            <div>
              <h3 className="text-sm font-bold text-[#161b26]">
                Notasi Partai (Putih &amp; Hitam · {sanMoveLog.length} ply)
              </h3>
              {movePairs.length === 0 ? (
                <p className="mt-2 text-xs text-[#667085]">
                  Belum ada langkah. Mulai gerakkan buah caturmu di papan.
                </p>
              ) : (
                <div className="mt-2.5 max-h-40 overflow-y-auto rounded-lg border border-[#eee9e2] bg-[#faf8f5]">
                  <table className="w-full font-mono text-xs tabular-nums">
                    <thead>
                      <tr className="border-b border-[#e4dfd8] text-left text-[#667085]">
                        <th className="w-12 px-3 py-1.5 font-semibold">#</th>
                        <th className="px-3 py-1.5 font-semibold">Putih</th>
                        <th className="px-3 py-1.5 font-semibold">Hitam</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#eee9e2]">
                      {movePairs.map((row) => (
                        <tr key={row.moveNum}>
                          <td className="px-3 py-1 text-[#667085]">
                            {row.moveNum}.
                          </td>
                          <td className="px-3 py-1 font-semibold text-[#161b26]">
                            {row.white}
                          </td>
                          <td className="px-3 py-1 font-semibold text-[#161b26]">
                            {row.black}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {moveHistory.length > 0 && (
              <div className="border-t border-[#eee9e2] pt-3">
                <h4 className="text-xs font-bold text-[#525b6c]">
                  Ringkasan evaluasi langkahmu ({moveHistory.length})
                </h4>
                <div className="mt-2 flex max-h-28 flex-wrap gap-1.5 overflow-y-auto font-mono">
                  {moveHistory.map((m, idx) => (
                    <span
                      key={`${m.moveUci}-${idx}`}
                      className={`rounded-md border px-2 py-0.5 text-xs font-semibold tabular-nums ${
                        CLASS_BADGE_STYLE[m.classification]
                      }`}
                    >
                      {idx + 1}. {m.moveSan} ({m.classification})
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
