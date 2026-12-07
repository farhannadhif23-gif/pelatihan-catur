"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Chess, type PieceSymbol } from "chess.js";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Lightbulb,
  Play,
  RotateCcw,
  Star,
  Video,
} from "lucide-react";
import { ChessBoard } from "@/components/ChessBoard";
import { PipoMascot } from "@/components/PipoMascot";
import { playChessSound } from "@/lib/sounds";
import { useSsci } from "@/lib/store";
import type { BoardArrow, BoardHighlight, Lesson, PipoMood } from "@/types/ssci";

interface LessonsViewProps {
  initialLessonId?: string | null;
  onClearInitial?: () => void;
}

const TRACK_DISPLAY: Record<string, string> = {
  Semua: "Semua Level",
  Pemula: "01 Basic",
  "Taktik Dasar": "02 Intermediate",
  "Endgame & Strategi": "03 Advance",
};

export function LessonsView({ initialLessonId, onClearInitial }: LessonsViewProps) {
  const { lessons, activeStudent, soundMuted, completeLesson } = useSsci();
  const [selectedTrack, setSelectedTrack] = useState<string>("Semua");
  const [activeLessonId, setActiveLessonId] = useState<string | null>(
    initialLessonId ?? null
  );

  useEffect(() => {
    if (initialLessonId) {
      setActiveLessonId(initialLessonId);
      onClearInitial?.();
    }
  }, [initialLessonId, onClearInitial]);

  const activeLesson = useMemo(
    () => lessons.find((l) => l.id === activeLessonId) ?? null,
    [lessons, activeLessonId]
  );

  if (activeLesson) {
    return (
      <LessonPlayer
        lesson={activeLesson}
        soundMuted={soundMuted}
        onExit={() => setActiveLessonId(null)}
        onComplete={(stars) =>
          completeLesson(activeLesson.id, stars, activeLesson.xpReward)
        }
      />
    );
  }

  const tracks = ["Semua", "Pemula", "Taktik Dasar", "Endgame & Strategi"];
  const filtered =
    selectedTrack === "Semua"
      ? lessons
      : lessons.filter((l) => l.track === selectedTrack);

  return (
    <div className="space-y-7">
      <div className="flex flex-col gap-4 border-b border-[#e4dfd8] pb-5 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-[#161b26] sm:text-3xl">
            Materi Interaktif SSCI
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-[#525b6c]">
            Setiap materi dilengkapi panah taktik dan latihan langkah langsung di papan catur.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {tracks.map((track) => (
            <button
              key={track}
              type="button"
              onClick={() => setSelectedTrack(track)}
              className={`rounded-md border px-3.5 py-2 text-xs font-semibold transition-colors ${
                selectedTrack === track
                  ? "border-[#c04954] bg-[#c04954] text-white"
                  : "border-[#cfc8be] bg-white text-[#525b6c] hover:bg-[#f1ede8] hover:text-[#161b26]"
              }`}
            >
              {TRACK_DISPLAY[track]}
            </button>
          ))}
        </div>
      </div>

      <div className="divide-y divide-[#e4dfd8] rounded-xl border border-[#e4dfd8] bg-white">
        {filtered.map((lesson) => {
          const progress = activeStudent.completedLessons[lesson.id];
          const stars = progress?.stars ?? 0;

          return (
            <div
              key={lesson.id}
              className="flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-display text-base font-bold text-[#161b26]">
                    {lesson.title}
                  </h2>
                  <span className="notation-chip">
                    {TRACK_DISPLAY[lesson.track] ?? lesson.track}
                  </span>
                  {lesson.source === "coach_custom" && (
                    <span className="rounded-full border border-[#f3cfd3] bg-[#fdf2f3] px-2.5 py-0.5 text-xs font-semibold text-[#a4343f]">
                      Materi Pelatih
                    </span>
                  )}
                  <span className="font-mono text-xs font-semibold text-[#525b6c] tabular-nums">
                    +{lesson.xpReward} XP
                  </span>
                </div>

                <p className="mt-1 text-sm text-[#525b6c]">
                  {lesson.description}
                </p>
                <p className="mt-1.5 text-xs text-[#667085] tabular-nums">
                  {lesson.unit} · {lesson.steps.length} langkah · ~{lesson.durationMinutes} mnt
                </p>
              </div>

              <div className="flex shrink-0 items-center gap-4">
                <div className="flex items-center gap-0.5" aria-label={`${stars} dari 3 bintang`}>
                  {[1, 2, 3].map((n) => (
                    <Star
                      key={n}
                      className={`h-4 w-4 ${
                        n <= stars
                          ? "fill-[#d97706] text-[#d97706]"
                          : "fill-transparent text-[#cfc8be]"
                      }`}
                    />
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => setActiveLessonId(lesson.id)}
                  className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-md px-4 py-2 text-xs font-semibold transition-colors ${
                    stars > 0
                      ? "border border-[#cfc8be] bg-white text-[#161b26] hover:bg-[#f1ede8]"
                      : "bg-[#c04954] text-white hover:bg-[#a73a44]"
                  }`}
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  {stars > 0 ? "Ulangi" : "Mulai"}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function LessonPlayer({
  lesson,
  soundMuted,
  onExit,
  onComplete,
}: {
  lesson: Lesson;
  soundMuted: boolean;
  onExit: () => void;
  onComplete: (stars: number) => void;
}) {
  const [stepIdx, setStepIdx] = useState(0);
  const step = lesson.steps[stepIdx];

  const [fen, setFen] = useState(step.fen);
  const [moveCursor, setMoveCursor] = useState(0);
  const [stepSolved, setStepSolved] = useState(step.type !== "challenge");
  const [hintLevel, setHintLevel] = useState(0);
  const [mistakes, setMistakes] = useState(0);
  const [hintsUsed, setHintsUsed] = useState(0);
  const [feedback, setFeedback] = useState<string>(step.instruction);
  const [mood, setMood] = useState<PipoMood>("happy");
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(
    null
  );
  const [finished, setFinished] = useState(false);

  useEffect(() => {
    setFen(step.fen);
    setMoveCursor(0);
    setStepSolved(step.type !== "challenge");
    setHintLevel(0);
    setFeedback(step.instruction);
    setMood("happy");
    setLastMove(null);
  }, [step]);

  const expectedMoveUci =
    step.type === "challenge" && step.solutionMoves
      ? step.solutionMoves[moveCursor]
      : undefined;

  const boardArrows: BoardArrow[] = useMemo(() => {
    const list: BoardArrow[] = [...(step.arrows ?? [])];
    if (hintLevel >= 2 && expectedMoveUci && !stepSolved) {
      list.push({
        from: expectedMoveUci.slice(0, 2),
        to: expectedMoveUci.slice(2, 4),
        color: "green",
      });
    }
    return list;
  }, [step.arrows, hintLevel, expectedMoveUci, stepSolved]);

  const boardHighlights: BoardHighlight[] = useMemo(() => {
    const list: BoardHighlight[] = [...(step.highlights ?? [])];
    if (hintLevel >= 1 && expectedMoveUci && !stepSolved) {
      list.push({
        square: expectedMoveUci.slice(0, 2),
        color: "yellow",
      });
    }
    return list;
  }, [step.highlights, hintLevel, expectedMoveUci, stepSolved]);

  function handleMove(from: string, to: string, promotion?: PieceSymbol) {
    if (step.type !== "challenge" || stepSolved || !expectedMoveUci) return false;

    const uci = `${from}${to}${promotion ?? ""}`;
    const matches =
      uci === expectedMoveUci ||
      (expectedMoveUci.length === 5 && `${from}${to}q` === expectedMoveUci && !promotion);

    if (!matches) {
      playChessSound("wrong", soundMuted);
      setMistakes((m) => m + 1);
      setMood("alert");
      setFeedback(
        step.wrongMoveMessage ??
          "Belum tepat! Coba perhatikan ancaman di papan atau klik tombol Hint."
      );
      return false;
    }

    const chess = new Chess(fen);
    const applied = chess.move({
      from,
      to,
      promotion: (expectedMoveUci[4] as PieceSymbol | undefined) ?? promotion,
    });
    if (!applied) return false;

    setFen(chess.fen());
    setLastMove({ from, to });
    setHintLevel(0);

    const nextIdx = moveCursor + 1;
    const totalMoves = step.solutionMoves?.length ?? 0;

    if (nextIdx >= totalMoves) {
      playChessSound("correct", soundMuted);
      setStepSolved(true);
      setMood("celebrate");
      setFeedback(step.successMessage ?? "Tepat sekali! Langkahmu sempurna!");
      return true;
    }

    playChessSound(applied.captured ? "capture" : "move", soundMuted);

    const oppUci = step.solutionMoves![nextIdx];
    setTimeout(() => {
      const oppChess = new Chess(chess.fen());
      const oppMove = oppChess.move({
        from: oppUci.slice(0, 2),
        to: oppUci.slice(2, 4),
        promotion: oppUci[4] as PieceSymbol | undefined,
      });
      if (oppMove) {
        setFen(oppChess.fen());
        setLastMove({ from: oppMove.from, to: oppMove.to });
        setMoveCursor(nextIdx + 1);
        setMood("happy");
        setFeedback("Bagus! Lawan membalas — sekarang tuntaskan rangkaian langkahmu!");
        playChessSound(oppMove.captured ? "capture" : "move", soundMuted);
      }
    }, 360);

    return true;
  }

  function handleNextStep() {
    if (stepIdx < lesson.steps.length - 1) {
      setStepIdx((i) => i + 1);
    } else {
      const penalty = mistakes + hintsUsed;
      const earnedStars = penalty === 0 ? 3 : penalty <= 2 ? 2 : 1;
      playChessSound("victory", soundMuted);
      onComplete(earnedStars);
      setFinished(true);
    }
  }

  function handleHint() {
    if (stepSolved) return;
    setHintsUsed((h) => h + 1);
    setHintLevel((lvl) => Math.min(2, lvl + 1));
    setMood("thinking");
    if (step.hintText) {
      setFeedback(`Petunjuk Pipo: ${step.hintText}`);
    }
  }

  const earnedStarsFinal =
    mistakes + hintsUsed === 0 ? 3 : mistakes + hintsUsed <= 2 ? 2 : 1;

  if (finished) {
    return (
      <div className="mx-auto max-w-xl rounded-xl border border-[#e4dfd8] bg-white p-7 text-center">
        <div className="flex justify-center">
          <PipoMascot mood="celebrate" size={96} />
        </div>
        <h2 className="mt-4 font-display text-2xl font-extrabold text-[#161b26]">
          Materi selesai
        </h2>
        <p className="mt-1 text-sm text-[#525b6c]">{lesson.title}</p>

        <div className="mt-4 flex items-center justify-center gap-1.5">
          {[1, 2, 3].map((n) => (
            <Star
              key={n}
              className={`h-8 w-8 ${
                n <= earnedStarsFinal
                  ? "fill-[#d97706] text-[#d97706]"
                  : "fill-transparent text-[#e4dfd8]"
              }`}
            />
          ))}
        </div>

        <div className="mt-4 inline-flex items-center gap-3 rounded-lg border border-[#e4dfd8] bg-[#f7f5f2] px-4 py-2 text-sm font-semibold text-[#161b26] tabular-nums">
          <span className="font-mono text-[#a4343f]">+{lesson.xpReward} XP</span>
          <span className="text-[#cfc8be]">·</span>
          <span>Kesalahan: {mistakes}</span>
          <span className="text-[#cfc8be]">·</span>
          <span>Petunjuk: {hintsUsed}</span>
        </div>

        <div className="mt-6 flex flex-wrap justify-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              setStepIdx(0);
              setMistakes(0);
              setHintsUsed(0);
              setFinished(false);
            }}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-md border border-[#cfc8be] bg-white px-4 py-2 text-sm font-semibold text-[#161b26] transition-colors hover:bg-[#f1ede8]"
          >
            <RotateCcw className="h-4 w-4" />
            Ulangi Materi
          </button>
          <button
            type="button"
            onClick={onExit}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-md bg-[#c04954] px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#a73a44]"
          >
            Kembali ke Daftar Materi
          </button>
        </div>
      </div>
    );
  }

  const progressPct = Math.round(
    ((stepIdx + (stepSolved ? 1 : 0.3)) / lesson.steps.length) * 100
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#e4dfd8] bg-white px-4 py-3.5">
        <button
          type="button"
          onClick={onExit}
          className="inline-flex items-center gap-1.5 rounded-md border border-[#cfc8be] bg-white px-3 py-1.5 text-xs font-semibold text-[#161b26] transition-colors hover:bg-[#f1ede8]"
        >
          <ArrowLeft className="h-4 w-4" />
          Daftar Materi
        </button>

        <div className="flex-1 px-2">
          <div className="mb-1.5 flex items-center justify-between text-xs font-semibold text-[#161b26]">
            <span>{lesson.title}</span>
            <span className="font-mono text-[#a4343f] tabular-nums">
              Langkah {stepIdx + 1} / {lesson.steps.length}
            </span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-[#f1ede8]">
            <div
              className="h-full rounded-full bg-[#c04954] transition-[width] duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(300px,490px)_1fr]">
        <div className="flex flex-col items-center">
          <ChessBoard
            fen={fen}
            orientation={step.orientation ?? "white"}
            interactive={step.type === "challenge" && !stepSolved}
            arrows={boardArrows}
            highlights={boardHighlights}
            lastMove={lastMove}
            onMove={handleMove}
          />
          <p className="mt-2.5 text-xs text-[#667085]">
            {step.type === "challenge"
              ? "Ketuk buah lalu ketuk kotak tujuan, atau geser langsung di papan."
              : "Perhatikan panah dan sorotan kotak pada papan."}
          </p>
        </div>

        <div className="space-y-4">
          <div className="rounded-xl border border-[#e4dfd8] bg-white p-5">
            <div className="flex items-start gap-3.5">
              <PipoMascot mood={mood} size={58} className="shrink-0" />
              <div className="flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="notation-chip">
                    {step.type === "challenge"
                      ? "Praktek"
                      : step.type === "video"
                      ? "Video"
                      : "Penjelasan"}
                  </span>
                  {stepSolved && step.type === "challenge" && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-[#bfe6d2] bg-[#edf8f2] px-2.5 py-0.5 text-xs font-semibold text-[#176644]">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Berhasil
                    </span>
                  )}
                </div>

                <h2 className="mt-2 font-display text-lg font-bold text-[#161b26]">
                  {step.title}
                </h2>
                <p className="mt-1.5 text-sm leading-relaxed text-[#525b6c]">
                  {feedback}
                </p>
              </div>
            </div>

            {step.videoUrl && (
              <div className="mt-4 overflow-hidden rounded-lg border border-[#e4dfd8] bg-[#161b26]">
                <div className="flex items-center gap-2 border-b border-[#e4dfd8] bg-[#f7f5f2] px-3 py-2 text-xs font-semibold text-[#161b26]">
                  <Video className="h-3.5 w-3.5" />
                  Video Pelatih SSCI
                </div>
                <iframe
                  src={step.videoUrl}
                  title={step.title}
                  className="aspect-video w-full"
                  allowFullScreen
                />
              </div>
            )}

            <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-[#e4dfd8] pt-4">
              {step.type === "challenge" && !stepSolved && (
                <>
                  <button
                    type="button"
                    onClick={handleHint}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-[#f3cfd3] bg-[#fdf2f3] px-3.5 py-2 text-xs font-semibold text-[#a4343f] transition-colors hover:bg-[#f9e1e4]"
                  >
                    <Lightbulb className="h-4 w-4" />
                    {hintLevel === 0 ? "Petunjuk Buah" : "Tunjukkan Panah"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setFen(step.fen);
                      setMoveCursor(0);
                      setLastMove(null);
                      setHintLevel(0);
                      setFeedback(step.instruction);
                      setMood("happy");
                    }}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-[#cfc8be] bg-white px-3.5 py-2 text-xs font-semibold text-[#525b6c] transition-colors hover:bg-[#f1ede8]"
                  >
                    <RotateCcw className="h-4 w-4" />
                    Reset Papan
                  </button>
                </>
              )}

              <button
                type="button"
                disabled={!stepSolved}
                onClick={handleNextStep}
                className={`ml-auto inline-flex min-h-[40px] items-center gap-1.5 rounded-md px-5 py-2 text-sm font-semibold transition-colors ${
                  stepSolved
                    ? "bg-[#c04954] text-white hover:bg-[#a73a44]"
                    : "cursor-not-allowed bg-[#f1ede8] text-[#667085]"
                }`}
              >
                {stepIdx === lesson.steps.length - 1
                  ? "Selesaikan Materi"
                  : "Langkah Berikutnya"}
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-[#e4dfd8] bg-white p-5">
            <h3 className="text-sm font-bold text-[#161b26]">
              Rangkaian langkah materi
            </h3>
            <ol className="mt-2.5 divide-y divide-[#e4dfd8]">
              {lesson.steps.map((s, idx) => (
                <li
                  key={s.id}
                  className={`flex items-center justify-between py-2 text-xs ${
                    idx === stepIdx
                      ? "font-bold text-[#a4343f]"
                      : idx < stepIdx
                      ? "font-medium text-[#176644]"
                      : "text-[#667085]"
                  }`}
                >
                  <span>
                    <span className="mr-2 font-mono tabular-nums">
                      0{idx + 1}
                    </span>
                    {s.title}
                  </span>
                  <span>
                    {idx < stepIdx
                      ? "Selesai"
                      : idx === stepIdx
                      ? "Aktif"
                      : s.type === "challenge"
                      ? "Praktek"
                      : "Teori"}
                  </span>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </div>
    </div>
  );
}
