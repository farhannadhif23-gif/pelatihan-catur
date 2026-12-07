"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Chess, type Color, type PieceSymbol } from "chess.js";
import {
  Bot,
  Flag,
  Lightbulb,
  MessageSquare,
  RotateCcw,
  Swords,
  Undo2,
} from "lucide-react";
import { ChessBoard } from "@/components/ChessBoard";
import { PipoMascot } from "@/components/PipoMascot";
import { BOT_PERSONAS } from "@/data/curriculum";
import {
  analyzeStudentMove,
  evaluateBoardStatic,
  findBestMove,
  pickBotMove,
} from "@/lib/chess-engine";
import { playChessSound } from "@/lib/sounds";
import { useSsci } from "@/lib/store";
import type {
  BoardArrow,
  BotPersona,
  MoveAnalysis,
  MoveClassification,
  PipoMood,
  PracticeDrill,
} from "@/types/ssci";

interface PracticeBotViewProps {
  initialDrillId?: string | null;
  onClearInitial?: () => void;
}

interface AiCoachReply {
  headline: string;
  explanation: string;
  tip: string;
  provider: string;
}

const CLASS_BADGE_STYLE: Record<MoveClassification, string> = {
  "Langkah Terbaik": "bg-emerald-50 text-emerald-700 border-emerald-200",
  "Langkah Bagus": "bg-sky-50 text-sky-700 border-sky-200",
  "Kurang Tepat": "bg-amber-50 text-amber-700 border-amber-200",
  Kesalahan: "bg-rose-50 text-rose-700 border-rose-200",
  Blunder: "bg-[#DC6B74] text-white border-[#DC6B74]",
};

export function PracticeBotView({
  initialDrillId,
  onClearInitial,
}: PracticeBotViewProps) {
  const {
    drills,
    activeStudent,
    soundMuted,
    completeDrill,
    consumeAiCoachQuota,
  } = useSsci();

  const [mode, setMode] = useState<"drill" | "sparring">("drill");
  const [selectedDrill, setSelectedDrill] = useState<PracticeDrill>(drills[0]);
  const [selectedBot, setSelectedBot] = useState<BotPersona>(BOT_PERSONAS[1]);
  const [playerColor, setPlayerColor] = useState<Color>("w");
  const [showEvalBar, setShowEvalBar] = useState(true);

  const [fenHistory, setFenHistory] = useState<string[]>([drills[0].fen]);
  const [fen, setFen] = useState<string>(drills[0].fen);
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(
    null
  );
  const [evalCp, setEvalCp] = useState<number>(0);
  const [hintArrow, setHintArrow] = useState<BoardArrow | null>(null);
  const [botThinking, setBotThinking] = useState(false);
  const [moveHistory, setMoveHistory] = useState<MoveAnalysis[]>([]);
  const [latestAnalysis, setLatestAnalysis] = useState<MoveAnalysis | null>(null);
  const [gameOverText, setGameOverText] = useState<string | null>(null);

  const [aiReply, setAiReply] = useState<AiCoachReply | null>(null);
  const [aiLoading, setAiLoading] = useState(false);

  const startSession = (
    nextMode: "drill" | "sparring",
    drill: PracticeDrill,
    bot: BotPersona,
    color: Color
  ) => {
    const startFen =
      nextMode === "drill"
        ? drill.fen
        : "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
    const startColor =
      nextMode === "drill" ? (drill.orientation === "white" ? "w" : "b") : color;

    setMode(nextMode);
    setSelectedDrill(drill);
    setSelectedBot(bot);
    setPlayerColor(startColor);
    setFen(startFen);
    setFenHistory([startFen]);
    setLastMove(null);
    setHintArrow(null);
    setMoveHistory([]);
    setLatestAnalysis(null);
    setGameOverText(null);
    setAiReply(null);
    setEvalCp(evaluateBoardStatic(new Chess(startFen)));

    if (nextMode === "sparring" && startColor === "b") {
      setBotThinking(true);
      setTimeout(() => {
        const botMove = pickBotMove(startFen, bot);
        if (botMove) {
          const c = new Chess(startFen);
          c.move(botMove);
          const nf = c.fen();
          setFen(nf);
          setFenHistory([startFen, nf]);
          setLastMove({ from: botMove.from, to: botMove.to });
          setEvalCp(evaluateBoardStatic(c));
          playChessSound("move", soundMuted);
        }
        setBotThinking(false);
      }, 350);
    }
  };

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

  function checkEndgame(chess: Chess): string | null {
    if (chess.isCheckmate()) {
      const winnerColor = chess.turn() === "w" ? "b" : "w";
      if (winnerColor === playerColor) {
        playChessSound("victory", soundMuted);
        if (mode === "drill") {
          completeDrill(selectedDrill.id, selectedDrill.xpReward);
        } else {
          completeDrill(`sparring-${selectedBot.id}`, 30);
        }
        return "SKAKMAT! Kamu Menang!";
      }
      return `Skakmat — ${selectedBot.name} menang kali ini. Yuk review bareng Pipo!`;
    }
    if (chess.isStalemate())
      return "Seri (Stalemate / Pat)! Hati-hati menyisakan langkah legal untuk Raja lawan.";
    if (chess.isDraw()) return "Permainan berakhir Seri (Remis).";
    return null;
  }

  function handleStudentMove(from: string, to: string, promotion?: PieceSymbol) {
    if (botThinking || gameOverText) return false;
    const chess = new Chess(fen);
    if (chess.turn() !== playerColor) return false;

    const uci = `${from}${to}${promotion ?? ""}`;
    const move = chess.move({ from, to, promotion });
    if (!move) return false;

    const fenBefore = fen;
    const fenAfter = chess.fen();

    const analysis = analyzeStudentMove(fenBefore, uci, playerColor);
    setLatestAnalysis(analysis);
    setMoveHistory((prev) => [...prev, analysis]);
    setAiReply(null);
    setHintArrow(null);

    setFen(fenAfter);
    setFenHistory((prev) => [...prev, fenAfter]);
    setLastMove({ from, to });
    setEvalCp(analysis.evalAfterCp);

    playChessSound(
      chess.inCheck() ? "check" : move.captured ? "capture" : "move",
      soundMuted
    );

    const endStatus = checkEndgame(chess);
    if (endStatus) {
      setGameOverText(endStatus);
      return true;
    }

    setBotThinking(true);
    setTimeout(() => {
      const botMove = pickBotMove(fenAfter, selectedBot);
      if (botMove) {
        const c2 = new Chess(fenAfter);
        const applied = c2.move(botMove);
        const nextFen = c2.fen();
        setFen(nextFen);
        setFenHistory((prev) => [...prev, nextFen]);
        setLastMove({ from: botMove.from, to: botMove.to });
        setEvalCp(evaluateBoardStatic(c2));
        playChessSound(
          c2.inCheck() ? "check" : applied.captured ? "capture" : "move",
          soundMuted
        );
        const end2 = checkEndgame(c2);
        if (end2) setGameOverText(end2);
      }
      setBotThinking(false);
    }, 380);

    return true;
  }

  function handleUndo() {
    if (botThinking || fenHistory.length < 2) return;
    const popCount = fenHistory.length >= 3 && !gameOverText ? 2 : 1;
    const nextHist = fenHistory.slice(0, Math.max(1, fenHistory.length - popCount));
    const prevFen = nextHist[nextHist.length - 1];
    setFenHistory(nextHist);
    setFen(prevFen);
    setLastMove(null);
    setGameOverText(null);
    setHintArrow(null);
    setEvalCp(evaluateBoardStatic(new Chess(prevFen)));
  }

  function handleHint() {
    if (botThinking || gameOverText) return;
    const res = findBestMove(fen, 2);
    if (res.bestMove) {
      setHintArrow({
        from: res.bestMove.from,
        to: res.bestMove.to,
        color: "green",
      });
    }
  }

  async function askAiCoach(askMode: "move" | "summary") {
    if (aiLoading) return;
    const ok = consumeAiCoachQuota();
    if (!ok) {
      setAiReply({
        headline: "Kuota AI Coach Hari Ini Sudah Habis",
        explanation:
          "Kamu sudah menggunakan seluruh kuota penjelasan Coach Pipo hari ini (8/8). Kuota akan diisi ulang besok!",
        tip: "Kamu tetap bisa menggunakan Eval Bar dan tombol Hint secara gratis tanpa batas.",
        provider: "quota-limit",
      });
      return;
    }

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
      const data = (await res.json()) as AiCoachReply;
      setAiReply(data);
    } catch {
      setAiReply({
        headline: "Koneksi Coach Pipo Terganggu",
        explanation: "Coba klik sekali lagi untuk mendapatkan penjelasan taktik.",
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

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 border-b border-[#e4dfd8] pb-5 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-[#161b26] sm:text-3xl">
            Sparring Bot &amp; Coach Pipo
          </h1>
          <p className="mt-1 text-sm text-[#525b6c]">
            Latih posisi drill atau sparring melawan lima karakter bot SSCI lengkap dengan Eval Bar dan evaluasi langkah.
          </p>
        </div>

        <div className="flex rounded-md border border-[#cfc8be] bg-white p-0.5">
          <button
            type="button"
            onClick={() => startSession("drill", selectedDrill, selectedBot, "w")}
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
            onClick={() => startSession("sparring", selectedDrill, selectedBot, playerColor)}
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
                className={`text-[11px] tabular-nums ${
                  selectedDrill.id === d.id ? "text-white/85" : "text-[#667085]"
                }`}
              >
                {d.category} · +{d.xpReward} XP
              </span>
            </button>
          ))}
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          {BOT_PERSONAS.map((b) => (
            <button
              key={b.id}
              type="button"
              onClick={() => startSession("sparring", selectedDrill, b, playerColor)}
              className={`rounded-md border px-3.5 py-2 text-left text-xs transition-colors ${
                selectedBot.id === b.id
                  ? "border-[#c04954] bg-[#c04954] text-white"
                  : "border-[#cfc8be] bg-white text-[#161b26] hover:bg-[#f1ede8]"
              }`}
            >
              <span className="block font-semibold tabular-nums">
                {b.name} ({b.elo})
              </span>
              <span
                className={`text-[11px] ${
                  selectedBot.id === b.id ? "text-white/85" : "text-[#667085]"
                }`}
              >
                {b.levelLabel}
              </span>
            </button>
          ))}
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
      )}

      {/* Workspace */}
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(300px,510px)_1fr]">
        <div className="space-y-3">
          {/* Opponent Bar */}
          <div className="flex items-center justify-between rounded-xl border border-[#e4dfd8] bg-white px-4 py-3">
            <div>
              <p className="text-sm font-bold leading-tight text-[#161b26]">
                {selectedBot.name}{" "}
                <span className="ml-1 font-mono text-xs font-semibold text-[#a4343f] tabular-nums">
                  ELO {selectedBot.elo}
                </span>
              </p>
              <p className="mt-0.5 text-xs text-[#667085]">
                {botThinking ? "Sedang berpikir..." : selectedBot.tagline}
              </p>
            </div>
            <label className="flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-[#525b6c]">
              <input
                type="checkbox"
                checked={showEvalBar}
                onChange={(e) => setShowEvalBar(e.target.checked)}
                className="accent-[#c04954]"
              />
              Eval Bar
            </label>
          </div>

          <ChessBoard
            fen={fen}
            orientation={playerColor === "w" ? "white" : "black"}
            interactive={!botThinking && !gameOverText}
            allowedColor={playerColor}
            arrows={hintArrow ? [hintArrow] : []}
            lastMove={lastMove}
            evalCp={evalCp}
            showEvalBar={showEvalBar}
            onMove={handleStudentMove}
            sizeClass="w-full max-w-[510px]"
          />

          {/* Board Action Bar */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleHint}
              disabled={botThinking || Boolean(gameOverText)}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md bg-[#c04954] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#a73a44] disabled:opacity-50"
            >
              <Lightbulb className="h-4 w-4" />
              Hint Terbaik
            </button>
            <button
              type="button"
              onClick={handleUndo}
              disabled={botThinking || fenHistory.length < 2}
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
            {!gameOverText && moveHistory.length >= 2 && (
              <button
                type="button"
                onClick={() =>
                  setGameOverText("Latihan diakhiri lebih awal untuk evaluasi.")
                }
                className="ml-auto inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-[#f3cfd3] bg-[#fdf2f3] px-3.5 py-2 text-xs font-semibold text-[#a4343f] transition-colors hover:bg-[#f9e1e4]"
              >
                <Flag className="h-3.5 w-3.5" />
                Selesai &amp; Review
              </button>
            )}
          </div>
        </div>

        {/* Right Column: Goal + Live Move Evaluation + AI Coach Pipo */}
        <div className="space-y-4">
          {mode === "drill" && (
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

          {gameOverText && (
            <div className="rounded-xl border border-[#c04954] bg-[#fdf2f3] p-5">
              <p className="font-display text-lg font-bold text-[#161b26]">
                {gameOverText}
              </p>
              <button
                type="button"
                onClick={() => askAiCoach("summary")}
                disabled={aiLoading}
                className="mt-3 inline-flex min-h-[38px] items-center gap-1.5 rounded-md bg-[#c04954] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#a73a44]"
              >
                <MessageSquare className="h-4 w-4" />
                {aiLoading
                  ? "Coach Pipo sedang menulis evaluasi..."
                  : "Minta Ringkasan Evaluasi Coach Pipo"}
              </button>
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
                    <h3 className="font-display text-base font-bold text-[#161b26]">
                      {aiReply.headline}
                    </h3>
                    <p className="text-sm leading-relaxed text-[#525b6c]">
                      {aiReply.explanation}
                    </p>
                    <p className="rounded-md border border-[#e4dfd8] bg-[#f7f5f2] px-3 py-2 text-xs font-semibold text-[#161b26]">
                      {aiReply.tip}
                    </p>
                    <p className="text-xs text-[#667085]">
                      Sumber:{" "}
                      {aiReply.provider === "gemini-2.5-flash"
                        ? "Gemini 2.5 Flash + Engine SSCI"
                        : "Mesin Analisis Taktik SSCI"}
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
                      disabled={aiLoading}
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
                    {selectedBot.greeting} Lakukan langkah pertamamu di papan — setiap langkah langsung dievaluasi mesin dan bisa ditanyakan ke Pipo.
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Move Analysis Log */}
          <div className="rounded-xl border border-[#e4dfd8] bg-white p-5">
            <h3 className="text-sm font-bold text-[#161b26]">
              Riwayat evaluasi langkah ({moveHistory.length})
            </h3>
            {moveHistory.length === 0 ? (
              <p className="mt-2 text-xs text-[#667085]">
                Belum ada langkah. Mulai gerakkan buah caturmu di papan.
              </p>
            ) : (
              <div className="mt-3 flex max-h-40 flex-wrap gap-1.5 overflow-y-auto font-mono">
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
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
