"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Chess, type PieceSymbol } from "chess.js";
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  Lightbulb,
  RotateCcw,
  Target,
} from "lucide-react";
import { ChessBoard } from "@/components/ChessBoard";
import { PipoMascot } from "@/components/PipoMascot";
import { playChessSound } from "@/lib/sounds";
import { useSsci } from "@/lib/store";
import {
  PUZZLE_THEME_LABELS,
  type BoardArrow,
  type BoardHighlight,
  type PipoMood,
  type PuzzleTheme,
} from "@/types/ssci";

interface PuzzlesViewProps {
  initialTheme?: PuzzleTheme | null;
  onClearInitial?: () => void;
}

export function PuzzlesView({ initialTheme, onClearInitial }: PuzzlesViewProps) {
  const { puzzles, activeStudent, soundMuted, recordPuzzleAttempt } = useSsci();

  const [mode, setMode] = useState<"rated" | "theme">(
    initialTheme ? "theme" : "rated"
  );
  const [selectedTheme, setSelectedTheme] = useState<PuzzleTheme | "all">(
    initialTheme ?? "all"
  );
  const [puzzleIdx, setPuzzleIdx] = useState(0);

  useEffect(() => {
    if (initialTheme) {
      setMode("theme");
      setSelectedTheme(initialTheme);
      setPuzzleIdx(0);
      onClearInitial?.();
    }
  }, [initialTheme, onClearInitial]);

  const queue = useMemo(() => {
    if (mode === "rated") {
      return [...puzzles].sort(
        (a, b) =>
          Math.abs(a.rating - activeStudent.puzzleRating) -
          Math.abs(b.rating - activeStudent.puzzleRating)
      );
    }
    if (selectedTheme === "all") return puzzles;
    return puzzles.filter((p) => p.theme === selectedTheme);
  }, [puzzles, mode, selectedTheme, activeStudent.puzzleRating]);

  const currentPuzzle = queue[puzzleIdx % Math.max(1, queue.length)] ?? puzzles[0];

  const [fen, setFen] = useState(currentPuzzle.fen);
  const [moveCursor, setMoveCursor] = useState(0);
  const [status, setStatus] = useState<"playing" | "solved" | "failed">("playing");
  const [hadMistake, setHadMistake] = useState(false);
  const [hintLevel, setHintLevel] = useState(0);
  const [mood, setMood] = useState<PipoMood>("thinking");
  const [feedback, setFeedback] = useState(
    `Giliran ${currentPuzzle.orientation === "white" ? "Putih" : "Hitam"}! Temukan langkah taktik terbaik.`
  );
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(
    null
  );
  const [ratingDeltaToast, setRatingDeltaToast] = useState<number | null>(null);

  useEffect(() => {
    setFen(currentPuzzle.fen);
    setMoveCursor(0);
    setStatus("playing");
    setHadMistake(false);
    setHintLevel(0);
    setMood("thinking");
    setLastMove(null);
    setRatingDeltaToast(null);
    setFeedback(
      `Giliran ${currentPuzzle.orientation === "white" ? "Putih" : "Hitam"}! Cari pola ${PUZZLE_THEME_LABELS[currentPuzzle.theme].id} (${PUZZLE_THEME_LABELS[currentPuzzle.theme].en}).`
    );
  }, [currentPuzzle]);

  const expectedMove = currentPuzzle.moves[moveCursor];

  const boardArrows: BoardArrow[] = useMemo(() => {
    if (hintLevel >= 2 && expectedMove && status === "playing") {
      return [
        {
          from: expectedMove.slice(0, 2),
          to: expectedMove.slice(2, 4),
          color: "green",
        },
      ];
    }
    return [];
  }, [hintLevel, expectedMove, status]);

  const boardHighlights: BoardHighlight[] = useMemo(() => {
    if (hintLevel >= 1 && expectedMove && status === "playing") {
      return [{ square: expectedMove.slice(0, 2), color: "yellow" }];
    }
    return [];
  }, [hintLevel, expectedMove, status]);

  function handleMove(from: string, to: string, promotion?: PieceSymbol) {
    if (status !== "playing" || !expectedMove) return false;
    const uci = `${from}${to}${promotion ?? ""}`;
    const isCorrect =
      uci === expectedMove ||
      (expectedMove.length === 5 && `${from}${to}q` === expectedMove && !promotion);

    if (!isCorrect) {
      playChessSound("wrong", soundMuted);
      setHadMistake(true);
      setMood("alert");
      setFeedback(
        "Hmm, langkah itu belum memaksimalkan taktik! Coba periksa Skak, Makan Buah, atau Ancaman Ganda."
      );
      return false;
    }

    const chess = new Chess(fen);
    const applied = chess.move({
      from,
      to,
      promotion: (expectedMove[4] as PieceSymbol | undefined) ?? promotion,
    });
    if (!applied) return false;

    setFen(chess.fen());
    setLastMove({ from, to });
    setHintLevel(0);

    const nextIdx = moveCursor + 1;
    if (nextIdx >= currentPuzzle.moves.length) {
      const clean = !hadMistake && hintLevel === 0;
      playChessSound("correct", soundMuted);
      setStatus("solved");
      setMood("celebrate");
      setFeedback(currentPuzzle.explanation);
      setRatingDeltaToast(clean ? 14 : -8);
      recordPuzzleAttempt(currentPuzzle, clean);
      return true;
    }

    playChessSound(applied.captured ? "capture" : "move", soundMuted);
    const oppUci = currentPuzzle.moves[nextIdx];
    setTimeout(() => {
      const oppChess = new Chess(chess.fen());
      const opp = oppChess.move({
        from: oppUci.slice(0, 2),
        to: oppUci.slice(2, 4),
        promotion: oppUci[4] as PieceSymbol | undefined,
      });
      if (opp) {
        setFen(oppChess.fen());
        setLastMove({ from: opp.from, to: opp.to });
        setMoveCursor(nextIdx + 1);
        setMood("happy");
        setFeedback("Langkah pertama benar! Lanjutkan untuk menuntaskan taktiknya!");
        playChessSound(opp.captured ? "capture" : "move", soundMuted);
      }
    }, 340);

    return true;
  }

  function revealSolution() {
    if (status !== "playing") return;
    const chess = new Chess(currentPuzzle.fen);
    let last: { from: string; to: string } | null = null;
    for (const uci of currentPuzzle.moves) {
      const m = chess.move({
        from: uci.slice(0, 2),
        to: uci.slice(2, 4),
        promotion: uci[4] as PieceSymbol | undefined,
      });
      if (m) last = { from: m.from, to: m.to };
    }
    setFen(chess.fen());
    setLastMove(last);
    setStatus("failed");
    setMood("thinking");
    setFeedback(`Solusi: ${currentPuzzle.explanation}`);
    setRatingDeltaToast(-8);
    recordPuzzleAttempt(currentPuzzle, false);
  }

  const allThemes = Object.keys(PUZZLE_THEME_LABELS) as PuzzleTheme[];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 border-b border-[#e4dfd8] pb-5 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-[#161b26] sm:text-3xl">
            Latihan Taktik
          </h1>
          <p className="mt-1 text-sm text-[#525b6c]">
            Bank soal terkurasi dari dataset Lichess CC0 dan soal eksklusif Pelatih SSCI.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="rounded-md border border-[#e4dfd8] bg-white px-3.5 py-2 text-xs font-semibold text-[#525b6c] tabular-nums">
            Rating Taktik:{" "}
            <span className="ml-1 font-mono text-sm font-bold text-[#a4343f]">
              {activeStudent.puzzleRating}
            </span>
          </div>
          <div className="flex rounded-md border border-[#cfc8be] bg-white p-0.5">
            <button
              type="button"
              onClick={() => {
                setMode("rated");
                setPuzzleIdx(0);
              }}
              className={`rounded px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                mode === "rated"
                  ? "bg-[#c04954] text-white"
                  : "text-[#525b6c] hover:text-[#161b26]"
              }`}
            >
              Mode Adaptif
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("theme");
                setPuzzleIdx(0);
              }}
              className={`rounded px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                mode === "theme"
                  ? "bg-[#c04954] text-white"
                  : "text-[#525b6c] hover:text-[#161b26]"
              }`}
            >
              Pilih Tema
            </button>
          </div>
        </div>
      </div>

      {mode === "theme" && (
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => {
              setSelectedTheme("all");
              setPuzzleIdx(0);
            }}
            className={`rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors ${
              selectedTheme === "all"
                ? "border-[#c04954] bg-[#c04954] text-white"
                : "border-[#cfc8be] bg-white text-[#525b6c] hover:bg-[#f1ede8] hover:text-[#161b26]"
            }`}
          >
            Semua Tema ({puzzles.length})
          </button>
          {allThemes.map((t) => {
            const count = puzzles.filter((p) => p.theme === t).length;
            if (count === 0) return null;
            return (
              <button
                key={t}
                type="button"
                onClick={() => {
                  setSelectedTheme(t);
                  setPuzzleIdx(0);
                }}
                className={`rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  selectedTheme === t
                    ? "border-[#c04954] bg-[#c04954] text-white"
                    : "border-[#cfc8be] bg-white text-[#525b6c] hover:bg-[#f1ede8] hover:text-[#161b26]"
                }`}
              >
                {PUZZLE_THEME_LABELS[t].id} ({count})
              </button>
            );
          })}
        </div>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(300px,490px)_1fr]">
        <div className="flex flex-col items-center">
          <ChessBoard
            fen={fen}
            orientation={currentPuzzle.orientation}
            interactive={status === "playing"}
            arrows={boardArrows}
            highlights={boardHighlights}
            lastMove={lastMove}
            onMove={handleMove}
          />
        </div>

        <div className="space-y-4">
          <div className="rounded-xl border border-[#e4dfd8] bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-full border border-[#f3cfd3] bg-[#fdf2f3] px-2.5 py-0.5 text-xs font-semibold text-[#a4343f]">
                  <Target className="h-3.5 w-3.5" />
                  {PUZZLE_THEME_LABELS[currentPuzzle.theme].id}
                </span>
                <span className="notation-chip">
                  ELO {currentPuzzle.rating}
                </span>
                <span className="text-xs text-[#667085]">
                  {currentPuzzle.source === "ssci_custom"
                    ? "Kurikulum SSCI"
                    : "Lichess CC0"}
                </span>
              </div>
              <span className="font-mono text-xs text-[#667085] tabular-nums">
                #{(puzzleIdx % queue.length) + 1} / {queue.length}
              </span>
            </div>

            <div className="mt-4 flex items-start gap-3.5">
              <PipoMascot mood={mood} size={58} className="shrink-0" />
              <div className="flex-1">
                <h2 className="font-display text-lg font-bold text-[#161b26]">
                  {currentPuzzle.title}
                </h2>
                <p className="mt-1 text-sm leading-relaxed text-[#525b6c]">
                  {feedback}
                </p>

                {ratingDeltaToast !== null && (
                  <div
                    className={`mt-3 inline-flex items-center gap-1.5 rounded-md border px-3 py-1 text-xs font-semibold tabular-nums ${
                      ratingDeltaToast > 0
                        ? "border-[#bfe6d2] bg-[#edf8f2] text-[#176644]"
                        : "border-[#f3cfd3] bg-[#fdf2f3] text-[#a4343f]"
                    }`}
                  >
                    {ratingDeltaToast > 0 ? (
                      <>
                        <CheckCircle2 className="h-4 w-4" />
                        +{ratingDeltaToast} Rating · +15 XP
                      </>
                    ) : (
                      <>Rating {ratingDeltaToast} · +2 XP latihan</>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-[#e4dfd8] pt-4">
              {status === "playing" ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setHintLevel((h) => Math.min(2, h + 1));
                      setMood("thinking");
                      setFeedback(`Petunjuk Pipo: ${currentPuzzle.hint}`);
                    }}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-[#f3cfd3] bg-[#fdf2f3] px-3.5 py-2 text-xs font-semibold text-[#a4343f] transition-colors hover:bg-[#f9e1e4]"
                  >
                    <Lightbulb className="h-4 w-4" />
                    {hintLevel === 0 ? "Petunjuk Buah" : "Tunjukkan Panah"}
                  </button>
                  <button
                    type="button"
                    onClick={revealSolution}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-[#cfc8be] bg-white px-3.5 py-2 text-xs font-semibold text-[#525b6c] transition-colors hover:bg-[#f1ede8]"
                  >
                    <Eye className="h-4 w-4" />
                    Lihat Solusi
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setFen(currentPuzzle.fen);
                      setMoveCursor(0);
                      setStatus("playing");
                      setHadMistake(false);
                      setHintLevel(0);
                      setLastMove(null);
                      setRatingDeltaToast(null);
                      setMood("thinking");
                      setFeedback("Coba pecahkan lagi tanpa bantuan.");
                    }}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-[#cfc8be] bg-white px-3.5 py-2 text-xs font-semibold text-[#161b26] transition-colors hover:bg-[#f1ede8]"
                  >
                    <RotateCcw className="h-4 w-4" />
                    Coba Lagi
                  </button>
                  <button
                    type="button"
                    onClick={() => setPuzzleIdx((i) => i + 1)}
                    className="ml-auto inline-flex min-h-[40px] items-center gap-1.5 rounded-md bg-[#c04954] px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#a73a44]"
                  >
                    Puzzle Berikutnya
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-[#e4dfd8] bg-white p-5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#161b26]">
                Akurasi tema taktik
              </h3>
              <span className="font-mono text-xs text-[#667085] tabular-nums">
                {activeStudent.solvedPuzzleIds.length} / {puzzles.length} selesai
              </span>
            </div>
            <div className="mt-3 grid grid-cols-2 divide-y divide-[#e4dfd8] rounded-lg border border-[#e4dfd8] sm:grid-cols-4 sm:divide-x sm:divide-y-0">
              {(["mateIn1", "fork", "pin", "skewer"] as PuzzleTheme[]).map((th) => {
                const st = activeStudent.themeStats[th] ?? { attempts: 0, solved: 0 };
                const acc =
                  st.attempts > 0 ? Math.round((st.solved / st.attempts) * 100) : 0;
                return (
                  <div key={th} className="px-3 py-2.5">
                    <p className="text-xs text-[#667085]">
                      {PUZZLE_THEME_LABELS[th].id}
                    </p>
                    <p className="mt-0.5 font-mono text-base font-bold text-[#161b26] tabular-nums">
                      {acc}%
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
