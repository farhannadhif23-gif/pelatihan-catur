"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { Chess, type PieceSymbol } from "chess.js";
import { CheckCircle2, X } from "lucide-react";
import { ChessBoard } from "@/components/ChessBoard";
import { PipoMascot } from "@/components/PipoMascot";
import { ModalSurface } from "@/components/ModalSurface";
import { Button } from "@/components/ui/Button";
import { playChessSound } from "@/lib/sounds";
import type { BoardTheme } from "@/types/ssci";

interface PlacementQuestion {
  id: string;
  label: string;
  fen: string;
  expectedUci: string;
  prompt: string;
  weight: number;
}

const PLACEMENT_QUESTIONS: PlacementQuestion[] = [
  {
    id: "pq-1",
    label: "Level Dasar",
    fen: "6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1",
    expectedUci: "e1e8",
    prompt: "Putih jalan. Temukan Skakmat dalam 1 langkah!",
    weight: 120,
  },
  {
    id: "pq-2",
    label: "Dasar Menengah",
    fen: "6k1/pp3ppp/8/2r5/8/4B3/PP3PPP/6K1 w - - 0 1",
    expectedUci: "e3c5",
    prompt: "Putih jalan. Tangkap buah Hitam yang tidak terjaga!",
    weight: 140,
  },
  {
    id: "pq-3",
    label: "Menengah",
    fen: "r3k3/5ppp/8/8/8/3Q4/5PPP/6K1 w - - 0 1",
    expectedUci: "d3e4",
    prompt: "Putih jalan. Buat Garpu Menteri (Skak + serang Benteng a8)!",
    weight: 160,
  },
  {
    id: "pq-4",
    label: "Lanjutan",
    fen: "4k3/ppp2p1p/8/8/4N1q1/8/PPP2PPP/6K1 w - - 0 1",
    expectedUci: "e4f6",
    prompt: "Putih jalan. Temukan Garpu Kuda mematikan ke Raja & Menteri!",
    weight: 180,
  },
];

interface PlacementQuizModalProps {
  open: boolean;
  boardTheme: BoardTheme;
  soundMuted: boolean;
  onComplete: (estimatedRating: number) => void;
  onSkip: () => void;
  onDismiss: () => void;
}

export function PlacementQuizModal({
  open,
  boardTheme,
  soundMuted,
  onComplete,
  onSkip,
  onDismiss,
}: PlacementQuizModalProps) {
  const [step, setStep] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [scoreRating, setScoreRating] = useState(600);
  const [done, setDone] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const titleId = useId();
  const advanceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (advanceTimer.current) clearTimeout(advanceTimer.current);
  }, []);

  if (!open) return null;

  const q = PLACEMENT_QUESTIONS[step];

  function advance(wasCorrect: boolean) {
    const nextCorrect = correctCount + (wasCorrect ? 1 : 0);
    const nextRating = scoreRating + (wasCorrect ? q.weight : 0);
    setCorrectCount(nextCorrect);
    setScoreRating(nextRating);

    if (step + 1 >= PLACEMENT_QUESTIONS.length) {
      setDone(true);
      setNote(null);
    } else {
      setStep((s) => s + 1);
      setNote(null);
    }
  }

  function handleMove(from: string, to: string, promotion?: PieceSymbol): boolean {
    if (done || !q || advanceTimer.current) return false;
    try {
      const c = new Chess(q.fen);
      const m = c.move({ from, to, promotion: promotion ?? "q" });
      if (!m) return false;
      const uci = `${from}${to}${m.promotion ?? ""}`;
      const ok = uci === q.expectedUci || c.isCheckmate();
      playChessSound(ok ? "correct" : "wrong", soundMuted);
      setNote(
        ok
          ? "Tepat sekali! Lanjut ke soal berikutnya..."
          : "Dicatat! Kita lanjut ke soal berikutnya."
      );
      advanceTimer.current = setTimeout(() => {
        advanceTimer.current = null;
        advance(ok);
      }, 450);
      return true;
    } catch {
      return false;
    }
  }

  return (
    <ModalSurface labelledBy={titleId} onDismiss={onDismiss} className="max-w-lg">
      <div className="p-5">
        <div className="flex items-start justify-between gap-3 border-b border-ssci-border pb-3">
          <div className="flex items-center gap-2.5">
            <PipoMascot mood={done ? "celebrate" : "happy"} size={44} />
            <div>
              <h2
                id={titleId}
                className="font-display text-lg font-extrabold text-ssci-ink"
              >
                Kuis Kalibrasi Level Awal
              </h2>
              <p className="text-xs text-ssci-subtle">
                {done
                  ? "Kalibrasi selesai!"
                  : `Soal ${step + 1} dari ${PLACEMENT_QUESTIONS.length} · ${q.label}`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onSkip}
            aria-label="Lewati kuis kalibrasi"
            data-initial-focus
            className="rounded-md p-1.5 text-ssci-subtle hover:bg-ssci-subtle-bg hover:text-ssci-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {done ? (
          <div className="py-6 text-center space-y-4">
            <CheckCircle2 className="mx-auto h-11 w-11 text-emerald-600" />
            <div>
              <p className="text-sm font-semibold text-ssci-muted">
                Kamu menjawab benar {correctCount} dari{" "}
                {PLACEMENT_QUESTIONS.length} posisi!
              </p>
              <p className="mt-1 font-display text-3xl font-extrabold text-ssci-rose-ink tabular-nums">
                Estimasi Rating: {scoreRating}
              </p>
              <p className="mt-1 text-xs text-ssci-subtle">
                Mode Adaptif di menu Latihan Taktik akan langsung menyesuaikan
                soal dengan rating ini.
              </p>
            </div>
            <Button onClick={() => onComplete(scoreRating)}>
              Simpan Rating &amp; Mulai Belajar
            </Button>
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            <p className="rounded-lg bg-ssci-canvas px-3 py-2 text-sm font-semibold text-ssci-ink">
              {q.prompt}
            </p>
            <div className="mx-auto max-w-[360px]">
              <ChessBoard
                fen={q.fen}
                orientation="white"
                boardTheme={boardTheme}
                interactive={!note}
                allowedColor="w"
                onMove={handleMove}
                sizeClass="w-full max-w-[360px]"
              />
            </div>
            {note && (
              <p className="text-center text-xs font-bold text-ssci-rose-ink">
                {note}
              </p>
            )}
            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                onClick={onSkip}
                className="text-xs font-semibold text-ssci-subtle hover:text-ssci-ink"
              >
                Lewati dulu
              </button>
              <button
                type="button"
                disabled={Boolean(note)}
                onClick={() => advance(false)}
                className="rounded-md border border-ssci-border-strong bg-white px-3 py-1.5 text-xs font-semibold text-ssci-muted hover:bg-ssci-subtle-bg disabled:opacity-50"
              >
                Tidak tahu / Lewati soal
              </button>
            </div>
          </div>
        )}
      </div>
    </ModalSurface>
  );
}
