"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Chess, type PieceSymbol } from "chess.js";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Lightbulb,
  Play,
  RotateCcw,
  Star,
  Video,
} from "lucide-react";
import { ChessBoard } from "@/components/ChessBoard";
import { Button } from "@/components/ui/Button";
import { PipoMascot } from "@/components/PipoMascot";
import {
  ALTERNATIVE_MOVE_PENDING_TEXT,
  useAlternativeMoveCheck,
} from "@/lib/alternative-move";
import { normalizeSafeVideoUrl } from "@/lib/security";
import { playChessSound } from "@/lib/sounds";
import { useSsci } from "@/lib/store";
import type { BoardArrow, BoardHighlight, BoardTheme, Lesson, PipoMood } from "@/types/ssci";

interface LessonsViewProps {
  initialLessonId?: string | null;
  initialTrack?: string | null;
  onClearInitial?: () => void;
}

const TRACK_DISPLAY: Record<string, string> = {
  Semua: "Semua Level",
  "Pra-Pemula": "00 Pra-Pemula",
  Pemula: "01 Basic",
  "Taktik Dasar": "02 Intermediate",
};

export function LessonsView({
  initialLessonId,
  initialTrack,
  onClearInitial,
}: LessonsViewProps) {
  const { lessons, activeStudent, soundMuted, boardTheme, completeLesson } = useSsci();
  const [selectedTrack, setSelectedTrack] = useState<string>(initialTrack ?? "Semua");
  const [activeLessonId, setActiveLessonId] = useState<string | null>(
    initialLessonId ?? null
  );

  useEffect(() => {
    if (initialTrack) {
      setSelectedTrack(initialTrack);
    }
    if (initialLessonId) {
      setActiveLessonId(initialLessonId);
    }
    if (initialLessonId || initialTrack) {
      onClearInitial?.();
    }
  }, [initialLessonId, initialTrack, onClearInitial]);

  const activeLesson = useMemo(
    () => lessons.find((l) => l.id === activeLessonId) ?? null,
    [lessons, activeLessonId]
  );

  if (activeLesson) {
    const alreadyCompleted = Boolean(activeStudent.completedLessons[activeLesson.id]);
    return (
      <LessonPlayer
        lesson={activeLesson}
        alreadyCompleted={alreadyCompleted}
        soundMuted={soundMuted}
        boardTheme={boardTheme}
        onExit={() => setActiveLessonId(null)}
        onComplete={(stars) =>
          completeLesson(activeLesson.id, stars, activeLesson.xpReward)
        }
      />
    );
  }

  const tracks = ["Semua", "Pra-Pemula", "Pemula", "Taktik Dasar"];
  const filtered =
    selectedTrack === "Semua"
      ? lessons
      : lessons.filter((l) => l.track === selectedTrack);

  return (
    <div className="space-y-7">
      <div className="flex flex-col gap-4 border-b border-ssci-border pb-5 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-ssci-ink sm:text-3xl">
            Materi Interaktif SSCI
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-ssci-muted">
            Setiap materi dilengkapi panah taktik dan latihan langkah langsung di papan catur.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {tracks.map((track) => {
            const count =
              track === "Semua"
                ? lessons.length
                : lessons.filter((l) => l.track === track).length;
            return (
              <button
                key={track}
                type="button"
                aria-pressed={selectedTrack === track}
                onClick={() => setSelectedTrack(track)}
                className={`rounded-md border px-3 py-2 text-xs font-semibold transition-colors ${
                  selectedTrack === track
                    ? "border-ssci-rose bg-ssci-rose text-white"
                    : "border-ssci-border-strong bg-white text-ssci-muted hover:bg-ssci-subtle-bg hover:text-ssci-ink"
                }`}
              >
                {TRACK_DISPLAY[track]}{" "}
                <span className="opacity-80">({count})</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="divide-y divide-ssci-border rounded-xl border border-ssci-border bg-white">
        {filtered.length === 0 ? (
          <div className="p-8 text-center text-sm text-ssci-muted">
            Belum ada materi di level ini. Pilih filter <strong>Semua Level</strong> atau tambahkan lewat Coach LMS.
          </div>
        ) : (
        filtered.map((lesson) => {
          const progress = activeStudent.completedLessons[lesson.id];
          const stars = progress?.stars ?? 0;

          return (
            <div
              key={lesson.id}
              className="flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-display text-base font-bold text-ssci-ink">
                    {lesson.title}
                  </h2>
                  <span className="notation-chip">
                    {TRACK_DISPLAY[lesson.track] ?? lesson.track}
                  </span>
                  {lesson.source === "coach_custom" && (
                    <span className="rounded-full border border-ssci-rose-border bg-ssci-rose-soft px-2.5 py-0.5 text-xs font-semibold text-ssci-rose-ink">
                      Materi Pelatih
                    </span>
                  )}
                  <span className="font-mono text-xs font-semibold text-ssci-muted tabular-nums">
                    +{lesson.xpReward} XP
                  </span>
                </div>

                <p className="mt-1 text-sm text-ssci-muted">
                  {lesson.description}
                </p>
                <p className="mt-1.5 text-xs text-ssci-subtle tabular-nums">
                  {lesson.unit} · {lesson.steps.length} langkah · ~{lesson.durationMinutes} mnt
                </p>
              </div>

              <div className="flex shrink-0 items-center gap-4">
                <div className="flex items-center gap-0.5" role="img" aria-label={`${stars} dari 3 bintang`}>
                  {[1, 2, 3].map((n) => (
                    <Star
                      key={n}
                      className={`h-4 w-4 ${
                        n <= stars
                          ? "fill-ssci-warn text-ssci-warn"
                          : "fill-transparent text-ssci-border-strong"
                      }`}
                    />
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => setActiveLessonId(lesson.id)}
                  className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-md px-4 py-2 text-xs font-semibold transition-colors ${
                    stars > 0
                      ? "border border-ssci-border-strong bg-white text-ssci-ink hover:bg-ssci-subtle-bg"
                      : "bg-ssci-rose text-white hover:bg-ssci-rose-hover"
                  }`}
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  {stars > 0 ? "Ulangi" : "Mulai"}
                </button>
              </div>
            </div>
          );
        })
        )}
      </div>
    </div>
  );
}

function LessonPlayer({
  lesson,
  alreadyCompleted,
  soundMuted,
  boardTheme,
  onExit,
  onComplete,
}: {
  lesson: Lesson;
  alreadyCompleted: boolean;
  soundMuted: boolean;
  boardTheme: BoardTheme;
  onExit: () => void;
  onComplete: (stars: number) => void;
}) {
  const [stepIdx, setStepIdx] = useState(0);
  const [maxReachedIdx, setMaxReachedIdx] = useState(0);
  const [earnedXpDisplay, setEarnedXpDisplay] = useState(
    alreadyCompleted ? Math.round(lesson.xpReward * 0.25) : lesson.xpReward
  );
  const [demoPlayed, setDemoPlayed] = useState(false);
  const oppTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const altCheck = useAlternativeMoveCheck();
  const cancelAltCheck = altCheck.cancel;
  const [videoStarted, setVideoStarted] = useState(false);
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
    if (oppTimerRef.current) {
      clearTimeout(oppTimerRef.current);
      oppTimerRef.current = null;
    }
    cancelAltCheck();
    setFen(step.fen);
    setMoveCursor(0);
    setStepSolved(step.type !== "challenge");
    setHintLevel(0);
    setDemoPlayed(false);
    setVideoStarted(false);
    setFeedback(step.instruction);
    setMood("happy");
    setLastMove(null);
    setMaxReachedIdx((m) => Math.max(m, stepIdx));
    return () => {
      if (oppTimerRef.current) {
        clearTimeout(oppTimerRef.current);
        oppTimerRef.current = null;
      }
    };
  }, [cancelAltCheck, step, stepIdx]);

  function handlePlayDemo() {
    if (!step.demoMove || step.demoMove.length < 4) return;
    if (demoPlayed) {
      setFen(step.fen);
      setLastMove(null);
      setDemoPlayed(false);
      return;
    }
    try {
      const c = new Chess(step.fen);
      const from = step.demoMove.slice(0, 2);
      const to = step.demoMove.slice(2, 4);
      const m = c.move({
        from,
        to,
        promotion: step.demoMove[4] as PieceSymbol | undefined,
      });
      if (m) {
        setFen(c.fen());
        setLastMove({ from: m.from, to: m.to });
        setDemoPlayed(true);
        playChessSound(m.captured ? "capture" : "move", soundMuted);
      }
    } catch {
      // ignore invalid demo move
    }
  }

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
    if (step.type !== "challenge" || stepSolved || !expectedMoveUci || altCheck.checking) return false;

    const uci = `${from}${to}${promotion ?? ""}`;
    let matches =
      uci === expectedMoveUci ||
      (expectedMoveUci.length === 5 && `${from}${to}q` === expectedMoveUci && !promotion);

    // Accept ANY legal checkmate move played by the student!
    let isAltMate = false;
    if (!matches) {
      try {
        const mateCheck = new Chess(fen);
        const appliedAlt = mateCheck.move({
          from,
          to,
          promotion: promotion ?? "q",
        });
        if (appliedAlt && mateCheck.isCheckmate()) {
          matches = true;
          isAltMate = true;
        }
      } catch {
        // ignore
      }
    }

    const applyAcceptedMove = (altEquivWin: boolean, treatAsAltMate: boolean) => {
      const chess = new Chess(fen);
      const chosenPromo = treatAsAltMate
        ? promotion
        : promotion ?? (expectedMoveUci[4] as PieceSymbol | undefined);
      const applied = chess.move({
        from,
        to,
        promotion: chosenPromo,
      });
      if (!applied) return false;

      setFen(chess.fen());
      setLastMove({ from, to });
      setHintLevel(0);

      const nextIdx = moveCursor + 1;
      const totalMoves = step.solutionMoves?.length ?? 0;

      if (chess.isCheckmate() || altEquivWin || nextIdx >= totalMoves) {
        playChessSound("correct", soundMuted);
        setStepSolved(true);
        setMood("celebrate");
        setFeedback(
          treatAsAltMate || altEquivWin
            ? `Tepat! ${applied.san}${chess.isCheckmate() ? " adalah skakmat." : " juga langkah yang kuat."}`
            : step.successMessage ?? "Tepat sekali! Langkahmu sempurna!"
        );
        return true;
      }

      playChessSound(applied.captured ? "capture" : "move", soundMuted);

      const oppUci = step.solutionMoves![nextIdx];
      const snapFen = chess.fen();
      oppTimerRef.current = setTimeout(() => {
        oppTimerRef.current = null;
        const oppChess = new Chess(snapFen);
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
    };

    const rejectWrongMove = () => {
      playChessSound("wrong", soundMuted);
      setMistakes((m) => m + 1);
      setMood("alert");
      setFeedback(
        step.wrongMoveMessage ??
          "Belum tepat! Coba perhatikan ancaman di papan atau klik tombol Hint."
      );
      return false;
    };

    // Accept equally winning alternative tactical moves when step isn't purely positional
    if (!matches && step.goalType !== "positional") {
      const checkUci =
        expectedMoveUci.length === 5 && !promotion ? `${from}${to}q` : uci;
      altCheck.evaluate(
        {
          fen,
          playedUci: checkUci,
          expectedUci: expectedMoveUci,
          goalType: step.goalType === "equality" ? "equality" : "win",
        },
        (altEval) => {
          if (altEval.verdict === "equal_win") {
            applyAcceptedMove(true, true);
            return;
          }
          if (altEval.verdict === "good_try") {
            playChessSound("move", soundMuted);
            setMood("thinking");
            setFeedback(
              altEval.message ??
                "Langkah bagus, tapi ada langkah lain yang jauh lebih kuat! Coba cari lagi tanpa penalti."
            );
            return;
          }
          rejectWrongMove();
        }
      );
      return false;
    }

    if (!matches) {
      return rejectWrongMove();
    }

    return applyAcceptedMove(false, isAltMate);
  }

  function handleNextStep() {
    if (stepIdx < lesson.steps.length - 1) {
      setStepIdx((i) => i + 1);
    } else {
      const penalty = mistakes + hintsUsed;
      const earnedStars = penalty === 0 ? 3 : penalty <= 2 ? 2 : 1;
      setEarnedXpDisplay(
        alreadyCompleted ? Math.round(lesson.xpReward * 0.25) : lesson.xpReward
      );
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
      <div className="mx-auto max-w-xl rounded-xl border border-ssci-border bg-white p-7 text-center">
        <div className="flex justify-center">
          <PipoMascot mood="celebrate" size={96} />
        </div>
        <h2 className="mt-4 font-display text-2xl font-extrabold text-ssci-ink">
          Materi selesai
        </h2>
        <p className="mt-1 text-sm text-ssci-muted">{lesson.title}</p>

        <div className="mt-4 flex items-center justify-center gap-1.5">
          {[1, 2, 3].map((n) => (
            <Star
              key={n}
              className={`h-8 w-8 ${
                n <= earnedStarsFinal
                  ? "fill-ssci-warn text-ssci-warn"
                  : "fill-transparent text-ssci-border"
              }`}
            />
          ))}
        </div>

        <div className="mt-4 inline-flex flex-wrap items-center justify-center gap-3 rounded-lg border border-ssci-border bg-ssci-bg px-4 py-2 text-sm font-semibold text-ssci-ink tabular-nums">
          <span className="font-mono text-ssci-rose-ink">
            +{earnedXpDisplay} XP{alreadyCompleted ? " (ulang 25%)" : ""}
          </span>
          <span className="text-ssci-border-strong">·</span>
          <span>Kesalahan: {mistakes}</span>
          <span className="text-ssci-border-strong">·</span>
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
            className="inline-flex min-h-[40px] items-center gap-2 rounded-md border border-ssci-border-strong bg-white px-4 py-2 text-sm font-semibold text-ssci-ink transition-colors hover:bg-ssci-subtle-bg"
          >
            <RotateCcw className="h-4 w-4" />
            Ulangi Materi
          </button>
          <Button onClick={onExit}>
            Kembali ke Daftar Materi
          </Button>
        </div>
      </div>
    );
  }

  const progressPct = Math.round(
    ((stepIdx + (stepSolved ? 1 : 0.3)) / lesson.steps.length) * 100
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-ssci-border bg-white px-4 py-3.5">
        <button
          type="button"
          onClick={onExit}
          className="inline-flex items-center gap-1.5 rounded-md border border-ssci-border-strong bg-white px-3 py-1.5 text-xs font-semibold text-ssci-ink transition-colors hover:bg-ssci-subtle-bg"
        >
          <ArrowLeft className="h-4 w-4" />
          Daftar Materi
        </button>

        <div className="flex-1 px-2">
          <div className="mb-1.5 flex items-center justify-between text-xs font-semibold text-ssci-ink">
            <span>{lesson.title}</span>
            <span className="font-mono text-ssci-rose-ink tabular-nums">
              Langkah {stepIdx + 1} / {lesson.steps.length}
            </span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-ssci-subtle-bg">
            <div
              className="h-full rounded-full bg-ssci-rose transition-[width] duration-300"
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
            boardTheme={boardTheme}
            interactive={step.type === "challenge" && !stepSolved && !altCheck.checking}
            arrows={demoPlayed ? [] : boardArrows}
            highlights={boardHighlights}
            lastMove={lastMove}
            onMove={handleMove}
          />
          <p className="mt-2.5 text-xs text-ssci-subtle">
            {step.type === "challenge"
              ? "Ketuk buah lalu ketuk kotak tujuan, atau geser langsung di papan."
              : "Perhatikan panah dan sorotan kotak pada papan."}
          </p>
        </div>

        <div className="space-y-4">
          <div className="rounded-xl border border-ssci-border bg-white p-5">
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
                    <span className="inline-flex items-center gap-1 rounded-full border border-ssci-success-border bg-ssci-success-soft px-2.5 py-0.5 text-xs font-semibold text-ssci-success">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Berhasil
                    </span>
                  )}
                </div>

                <h2 className="mt-2 font-display text-lg font-bold text-ssci-ink">
                  {step.title}
                </h2>
                <p role="status" className="mt-1.5 text-sm leading-relaxed text-ssci-muted">
                  {altCheck.checking ? ALTERNATIVE_MOVE_PENDING_TEXT : feedback}
                </p>
              </div>
            </div>

            {step.videoUrl && (() => {
              const safeSrc = normalizeSafeVideoUrl(step.videoUrl);
              if (!safeSrc) {
                return (
                  <p className="mt-4 rounded-md border border-ssci-danger-border bg-ssci-danger-soft px-3 py-2 text-xs font-medium text-ssci-danger">
                    Tautan video tidak valid atau bukan domain YouTube/Vimeo HTTPS yang diizinkan.
                  </p>
                );
              }
              return (
                <div className="mt-4 overflow-hidden rounded-lg border border-ssci-border bg-ssci-ink">
                  <div className="flex items-center gap-2 border-b border-ssci-border bg-ssci-bg px-3 py-2 text-xs font-semibold text-ssci-ink">
                    <Video className="h-3.5 w-3.5" />
                    Video Pelatih SSCI
                  </div>
                  {videoStarted ? (
                    <iframe
                      src={safeSrc}
                      title={step.title}
                      className="aspect-video w-full"
                      referrerPolicy="strict-origin-when-cross-origin"
                      sandbox="allow-scripts allow-same-origin allow-presentation"
                      allow="accelerometer; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => setVideoStarted(true)}
                      className="flex aspect-video w-full flex-col items-center justify-center gap-2 bg-ssci-ink text-sm font-semibold text-white hover:bg-[var(--illust-222938)]"
                    >
                      <Play className="h-8 w-8" />
                      Putar video pelatih
                    </button>
                  )}
                </div>
              );
            })()}

            <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-ssci-border pt-4">
              {stepIdx > 0 && (
                <button
                  type="button"
                  onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-ssci-border-strong bg-white px-3 py-2 text-xs font-semibold text-ssci-ink transition-colors hover:bg-ssci-subtle-bg"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Sebelumnya
                </button>
              )}
              {step.type !== "challenge" && step.demoMove && (
                <button
                  type="button"
                  onClick={handlePlayDemo}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-ssci-rose-border bg-ssci-rose-soft px-3.5 py-2 text-xs font-semibold text-ssci-rose-ink transition-colors hover:bg-ssci-rose-soft"
                >
                  {demoPlayed ? (
                    <>
                      <RotateCcw className="h-3.5 w-3.5" />
                      Reset Demo
                    </>
                  ) : (
                    <>
                      <Play className="h-3.5 w-3.5 fill-current" />
                      Putar Demo Langkah
                    </>
                  )}
                </button>
              )}
              {step.type === "challenge" && !stepSolved && (
                <>
                  <button
                    type="button"
                    onClick={handleHint}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-ssci-rose-border bg-ssci-rose-soft px-3.5 py-2 text-xs font-semibold text-ssci-rose-ink transition-colors hover:bg-ssci-rose-soft"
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
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-ssci-border-strong bg-white px-3.5 py-2 text-xs font-semibold text-ssci-muted transition-colors hover:bg-ssci-subtle-bg"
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
                    ? "bg-ssci-rose text-white hover:bg-ssci-rose-hover"
                    : "cursor-not-allowed bg-ssci-subtle-bg text-ssci-subtle"
                }`}
              >
                {stepIdx === lesson.steps.length - 1
                  ? "Selesaikan Materi"
                  : "Langkah Berikutnya"}
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-ssci-border bg-white p-5">
            <h3 className="text-sm font-bold text-ssci-ink">
              Rangkaian langkah materi
            </h3>
            <ol className="mt-2.5 divide-y divide-ssci-border">
              {lesson.steps.map((s, idx) => {
                const canJump = idx <= maxReachedIdx;
                return (
                  <li key={s.id} className="py-1">
                    <button
                      type="button"
                      disabled={!canJump}
                      onClick={() => canJump && setStepIdx(idx)}
                      className={`flex w-full items-center justify-between rounded px-2 py-1.5 text-left text-xs transition-colors ${
                        idx === stepIdx
                          ? "bg-ssci-rose-soft font-bold text-ssci-rose-ink"
                          : idx < stepIdx
                          ? "font-medium text-ssci-success hover:bg-ssci-bg"
                          : canJump
                          ? "text-ssci-ink hover:bg-ssci-bg"
                          : "cursor-not-allowed text-ssci-subtle"
                      }`}
                    >
                      <span>
                        <span className="mr-2 font-mono tabular-nums">
                          {String(idx + 1).padStart(2, "0")}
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
                    </button>
                  </li>
                );
              })}
            </ol>
          </div>
        </div>
      </div>
    </div>
  );
}
