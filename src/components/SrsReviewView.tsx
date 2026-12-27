"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Chess, type PieceSymbol } from "chess.js";
import {
  ArrowRight,
  Award,
  Brain,
  CalendarClock,
  CheckCircle2,
  Lightbulb,
  RefreshCw,
  RotateCcw,
  Volume2,
} from "lucide-react";
import { ChessBoard } from "@/components/ChessBoard";
import { playChessSfx, speakIndonesian } from "@/lib/audio-manager";
import {
  ALTERNATIVE_MOVE_PENDING_TEXT,
  useAlternativeMoveCheck,
} from "@/lib/alternative-move";
import { useSsci } from "@/lib/store";
import {
  PUZZLE_THEME_LABELS,
  type BoardArrow,
  type BoardHighlight,
  type PuzzleTheme,
  type SrsCard,
} from "@/types/ssci";

const STAGE_LABELS: Record<1 | 2 | 3 | 4, string> = {
  1: "Tahap 1 (+1 hari)",
  2: "Tahap 2 (+3 hari)",
  3: "Tahap 3 (+7 hari)",
  4: "Tahap 4 (+14 hari)",
};

interface SrsApiResponse {
  dueCards: SrsCard[];
  upcomingCards: SrsCard[];
  masteredCards: SrsCard[];
  allCards: SrsCard[];
  stats: { due: number; upcoming: number; mastered: number; total: number };
}

interface SrsReviewViewProps {
  onDueCountChange?: (count: number) => void;
  onNavigate?: (tab: "puzzles" | "review") => void;
}

export function SrsReviewView({
  onDueCountChange,
  onNavigate,
}: SrsReviewViewProps) {
  const {
    activeStudent,
    soundMuted,
    ttsEnabled,
    boardTheme,
    recordSrsReviewCompleted,
  } = useSsci();
  const oppTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const altCheck = useAlternativeMoveCheck();

  useEffect(() => {
    return () => {
      if (oppTimerRef.current) clearTimeout(oppTimerRef.current);
    };
  }, []);

  const [data, setData] = useState<SrsApiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [practiceUpcoming, setPracticeUpcoming] = useState(false);

  const [activeCardId, setActiveCardId] = useState<string | null>(null);
  const [boardFen, setBoardFen] = useState<string>(new Chess().fen());
  const [moveIdx, setMoveIdx] = useState(0);
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(
    null
  );
  const [wrongCount, setWrongCount] = useState(0);
  const [hintStage, setHintStage] = useState<0 | 1 | 2>(0);
  const [cardSolved, setCardSolved] = useState(false);
  const [reviewSaving, setReviewSaving] = useState(false);
  const [retryReview, setRetryReview] = useState<{ card: SrsCard; clean: boolean; hint: boolean } | null>(null);
  const reviewInFlight = useRef(false);
  const [feedback, setFeedback] = useState<{
    type: "info" | "ok" | "err";
    text: string;
  } | null>(null);

  const fetchCards = useCallback(async () => {
    setLoading(true);
    setLoadError(false);
    try {
      const res = await fetch(
        `/api/srs/due?studentId=${encodeURIComponent(activeStudent.id)}`,
        { cache: "no-store" }
      );
      if (!res.ok) throw new Error(`SRS_LOAD_${res.status}`);
      const json = (await res.json()) as SrsApiResponse;
      setData(json);
      onDueCountChange?.(json.stats.due);
    } catch {
      // Only a completed load may show the "all clear" state; a failed load must offer a retry.
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, [activeStudent.id, onDueCountChange]);

  useEffect(() => {
    fetchCards();
  }, [fetchCards]);

  const queue = useMemo(() => {
    if (!data) return [];
    if (data.dueCards.length > 0 && !practiceUpcoming) return data.dueCards;
    return [...data.dueCards, ...data.upcomingCards];
  }, [data, practiceUpcoming]);

  const activeCard = useMemo(() => {
    if (queue.length === 0) return null;
    if (activeCardId) {
      const found = queue.find((c) => c.id === activeCardId);
      if (found) return found;
    }
    return queue[0];
  }, [queue, activeCardId]);

  const resetBoardForCard = useCallback((card: SrsCard | null) => {
    if (oppTimerRef.current) {
      clearTimeout(oppTimerRef.current);
      oppTimerRef.current = null;
    }
    if (!card) return;
    setBoardFen(card.fen);
    setMoveIdx(0);
    setLastMove(null);
    setWrongCount(0);
    setHintStage(0);
    setCardSolved(false);
    setRetryReview(null);
    setFeedback({
      type: "info",
      text: `Giliran ${card.orientation === "white" ? "Putih" : "Hitam"}! Temukan langkah terbaik tanpa Hint untuk naik tahap.`,
    });
  }, []);

  useEffect(() => {
    if (activeCard) {
      resetBoardForCard(activeCard);
    }
  }, [activeCard, resetBoardForCard]);

  const expectedUci = activeCard?.solutionMoves[moveIdx] ?? "";

  const arrows: BoardArrow[] = useMemo(() => {
    if (!activeCard || cardSolved || hintStage < 2 || expectedUci.length < 4) {
      return [];
    }
    return [
      {
        from: expectedUci.slice(0, 2),
        to: expectedUci.slice(2, 4),
        color: "green",
      },
    ];
  }, [activeCard, cardSolved, hintStage, expectedUci]);

  const highlights: BoardHighlight[] = useMemo(() => {
    if (!activeCard || cardSolved || hintStage < 1 || expectedUci.length < 2) {
      return [];
    }
    return [{ square: expectedUci.slice(0, 2), color: "yellow" }];
  }, [activeCard, cardSolved, hintStage, expectedUci]);

  async function finalizeCard(card: SrsCard, solvedCleanly: boolean, usedHint: boolean) {
    if (reviewInFlight.current) return;
    reviewInFlight.current = true;
    setReviewSaving(true);
    setCardSolved(true);
    setRetryReview(null);
    setFeedback({ type: "info", text: "Menyimpan hasil latihan ulang…" });
    playChessSfx("success", soundMuted);

    try {
      const res = await fetch("/api/srs/review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cardId: card.id,
          studentId: activeStudent.id,
          solvedCleanly,
          usedHint,
          expectedLastReviewedAt: card.lastReviewedAt ?? null,
        }),
      });

      if (res.ok) {
        const json = (await res.json()) as { card: SrsCard };
        const updated = json.card;
        recordSrsReviewCompleted(15);

        const nextDateStr = new Date(updated.nextReviewAt).toLocaleDateString(
          "id-ID",
          { day: "numeric", month: "short" }
        );

        const msg =
          updated.status === "mastered"
            ? `MASTERED! Kamu lulus 2x berturut-turut tanpa Hint! +15 XP — ${card.explanation}`
            : solvedCleanly && !usedHint
            ? `Benar bersih! Naik ke ${STAGE_LABELS[updated.stage]} (jadwal ulang: ${nextDateStr}). +15 XP!`
            : `Terselesaikan! Karena ada salah/Hint, jadwal di-reset ke ${STAGE_LABELS[updated.stage]} agar makin hafal.`;

        setFeedback({ type: "ok", text: msg });
        if (ttsEnabled) {
          speakIndonesian(
            updated.status === "mastered"
              ? "Hebat sekali! Kartu ini sudah kamu kuasai penuh!"
              : "Tepat sekali! Jadwal latihan ulang sudah diperbarui.",
            { muted: soundMuted }
          );
        }
      } else {
        throw new Error("Review save failed");
      }
    } catch {
      setFeedback({ type: "err", text: "Hasil latihan ulang belum tersimpan. Coba simpan lagi." });
      setRetryReview({ card, clean: solvedCleanly, hint: usedHint });
    } finally {
      reviewInFlight.current = false;
      setReviewSaving(false);
    }
  }

  function handleMove(from: string, to: string, promotion?: PieceSymbol): boolean {
    if (!activeCard || cardSolved || altCheck.checking) return false;

    const chess = new Chess(boardFen);
    let moved;
    try {
      moved = chess.move({ from, to, promotion: promotion ?? "q" });
    } catch {
      return false;
    }
    if (!moved) return false;

    const uci = `${from}${to}${moved.promotion ?? ""}`;
    const isAltMate = chess.isCheckmate();
    const matches =
      uci === expectedUci ||
      (expectedUci.length === 4 && uci.startsWith(expectedUci)) ||
      isAltMate;

    const applyAcceptedMove = (altEquivWin: boolean) => {
      playChessSfx(moved.captured ? "capture" : "move", soundMuted);
      setBoardFen(chess.fen());
      setLastMove({ from, to });

      const nextIdx = moveIdx + 1;
      if (isAltMate || altEquivWin || nextIdx >= activeCard.solutionMoves.length) {
        finalizeCard(activeCard, wrongCount === 0, hintStage > 0);
        return true;
      }

      const oppUci = activeCard.solutionMoves[nextIdx];
      if (oppTimerRef.current) clearTimeout(oppTimerRef.current);
      oppTimerRef.current = setTimeout(() => {
        try {
          const nextChess = new Chess(chess.fen());
          const oppMoved = nextChess.move({
            from: oppUci.slice(0, 2),
            to: oppUci.slice(2, 4),
            promotion: (oppUci[4] as PieceSymbol | undefined) ?? "q",
          });
          if (oppMoved) {
            setBoardFen(nextChess.fen());
            setLastMove({ from: oppMoved.from, to: oppMoved.to });
            setMoveIdx(nextIdx + 1);
            playChessSfx("move", soundMuted);
          }
        } catch {
          finalizeCard(activeCard, wrongCount === 0, hintStage > 0);
        }
      }, 360);

      return true;
    };

    if (!matches && expectedUci) {
      altCheck.evaluate(
        {
          fen: boardFen,
          playedUci: uci,
          expectedUci,
          goalType: "win",
        },
        (altEval) => {
          if (altEval.verdict === "equal_win") {
            applyAcceptedMove(true);
            return;
          }
          if (altEval.verdict === "good_try") {
            playChessSfx("move", soundMuted);
            setFeedback({
              type: "info",
              text:
                altEval.message ??
                "Langkah bagus, tapi ada langkah lain yang jauh lebih kuat! Coba cari lagi tanpa penalti.",
            });
            return;
          }
          playChessSfx("error", soundMuted);
          setWrongCount((w) => w + 1);
          setFeedback({
            type: "err",
            text: "Belum tepat! Periksa lagi ancaman di papan atau gunakan tombol Hint.",
          });
        }
      );
      return false;
    }

    if (!matches) {
      playChessSfx("error", soundMuted);
      setWrongCount((w) => w + 1);
      setFeedback({
        type: "err",
        text: "Belum tepat! Periksa lagi ancaman di papan atau gunakan tombol Hint.",
      });
      return false;
    }

    return applyAcceptedMove(false);
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[#e4dfd8] pb-4">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-[#161b26]">
            Bank Latihan Ulang (Spaced Repetition)
          </h1>
          <p className="mt-1 text-sm text-[#525b6c]">
            Semua puzzle yang salah/pakai Hint &amp; Blunder (&gt;2 pion) dari partaimu
            otomatis dijadwalkan ulang di Hari ke-1, 3, 7, 14 hingga lulus 2x bersih tanpa
            Hint.
          </p>
        </div>

        <button
          type="button"
          onClick={fetchCards}
          className="inline-flex items-center gap-1.5 rounded-md border border-[#d8d2c9] bg-white px-3.5 py-2 text-xs font-semibold text-[#161b26] hover:bg-[#f1ede8]"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Segarkan Antrean
        </button>
      </header>

      {/* Stats Strip */}
      <section className="grid grid-cols-2 overflow-hidden rounded-xl border border-[#e4dfd8] bg-white sm:grid-cols-4">
        <div className="border-b border-r border-[#e4dfd8] p-4 sm:border-b-0">
          <p className="text-xs text-[#667085]">Siap Diulang Hari Ini</p>
          <p className="mt-1 text-2xl font-extrabold text-[#c04954] tabular-nums">
            {data?.stats.due ?? 0}
          </p>
        </div>
        <div className="border-b border-[#e4dfd8] p-4 sm:border-b-0 sm:border-r">
          <p className="text-xs text-[#667085]">Terjadwal (1 / 3 / 7 / 14 hr)</p>
          <p className="mt-1 text-2xl font-extrabold text-[#161b26] tabular-nums">
            {data?.stats.upcoming ?? 0}
          </p>
        </div>
        <div className="border-r border-[#e4dfd8] p-4">
          <p className="text-xs text-[#667085]">Sudah Dikuasai (Mastered)</p>
          <p className="mt-1 text-2xl font-extrabold text-emerald-700 tabular-nums">
            {data?.stats.mastered ?? 0}
          </p>
        </div>
        <div className="p-4">
          <p className="text-xs text-[#667085]">Total Kartu Pribadi</p>
          <p className="mt-1 text-2xl font-extrabold text-[#161b26] tabular-nums">
            {data?.stats.total ?? 0}
          </p>
        </div>
      </section>

      {loading ? (
        <div className="rounded-xl border border-[#e4dfd8] bg-white p-8 text-center text-sm text-[#667085]">
          Memuat Bank Latihan Ulang...
        </div>
      ) : loadError ? (
        <div
          role="alert"
          className="rounded-xl border border-[#f3cfd3] bg-white p-8 text-center"
        >
          <h2 className="font-display text-lg font-extrabold text-[#161b26]">
            Bank Latihan Ulang gagal dimuat
          </h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-[#525b6c]">
            Periksa koneksi internetmu, lalu coba lagi. Kartu latihanmu tetap tersimpan.
          </p>
          <button
            type="button"
            onClick={fetchCards}
            className="mt-5 rounded-md bg-[#c04954] px-4 py-2 text-sm font-semibold text-white hover:bg-[#a73a44]"
          >
            Coba lagi
          </button>
        </div>
      ) : !activeCard ? (
        <section className="rounded-xl border border-[#e4dfd8] bg-white p-8 text-center">
          <Brain className="mx-auto h-10 w-10 text-emerald-600" />
          <h2 className="mt-3 font-display text-lg font-extrabold text-[#161b26]">
            Bank Latihan Ulang Masih Kosong / Semua Tuntas!
          </h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-[#525b6c]">
            Kartu akan otomatis muncul di sini saat ada soal taktik yang salah/pakai Hint
            atau saat kamu menganalisis partai yang memiliki Blunder (&gt;2 pion).
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2.5">
            {onNavigate && (
              <>
                <button
                  type="button"
                  onClick={() => onNavigate("puzzles")}
                  className="rounded-md bg-[#c04954] px-4 py-2 text-sm font-semibold text-white hover:bg-[#a73a44]"
                >
                  Latihan Puzzle Taktik
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate("review")}
                  className="rounded-md border border-[#d8d2c9] bg-white px-4 py-2 text-sm font-semibold text-[#161b26] hover:bg-[#f1ede8]"
                >
                  Analisis Partai (PGN / Bot)
                </button>
              </>
            )}
          </div>
        </section>
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,510px)_1fr]">
          {/* Active SRS Board */}
          <div className="rounded-xl border border-[#e4dfd8] bg-white p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  className={`rounded px-2 py-0.5 text-xs font-bold ${
                    activeCard.sourceType === "game_blunder"
                      ? "bg-rose-100 text-rose-800"
                      : "bg-sky-100 text-sky-800"
                  }`}
                >
                  {activeCard.sourceType === "game_blunder"
                    ? "Blunder Partaimu"
                    : "Puzzle Kurikulum"}
                </span>
                <span className="rounded bg-[#f1ede8] px-2 py-0.5 text-xs font-bold text-[#161b26]">
                  {STAGE_LABELS[activeCard.stage]}
                </span>
                <span className="rounded bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-900">
                  Streak Bersih: {activeCard.cleanStreak}/2
                </span>
              </div>
              <span className="text-xs font-semibold text-[#667085]">
                {activeCard.theme === "blunder"
                  ? "Perbaikan Blunder"
                  : PUZZLE_THEME_LABELS[activeCard.theme as PuzzleTheme]?.id ??
                    activeCard.theme}
              </span>
            </div>

            <p className="mb-3 text-sm font-bold text-[#161b26]">
              {activeCard.sourceLabel}
            </p>

            <ChessBoard
              fen={boardFen}
              orientation={activeCard.orientation}
              boardTheme={boardTheme}
              interactive={!cardSolved && !altCheck.checking}
              allowedColor={activeCard.orientation === "white" ? "w" : "b"}
              arrows={arrows}
              highlights={highlights}
              lastMove={lastMove}
              onMove={handleMove}
            />

            {(altCheck.checking || feedback) && (
              <div
                role="status"
                className={`mt-3 rounded-lg p-3 text-xs font-semibold leading-relaxed ${
                  feedback?.type === "ok"
                    ? "bg-emerald-50 text-emerald-900"
                    : feedback?.type === "err"
                    ? "bg-rose-50 text-rose-900"
                    : "bg-[#faf8f5] text-[#161b26]"
                }`}
              >
                {altCheck.checking ? ALTERNATIVE_MOVE_PENDING_TEXT : feedback?.text}
              </div>
            )}

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-2">
                {!cardSolved ? (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        setHintStage((s) => (s < 2 ? ((s + 1) as 1 | 2) : 2))
                      }
                      className="inline-flex items-center gap-1.5 rounded-md border border-[#d8d2c9] bg-white px-3 py-1.5 text-xs font-semibold text-[#161b26] hover:bg-[#f1ede8]"
                    >
                      <Lightbulb className="h-3.5 w-3.5 text-amber-600" />
                      {hintStage === 0
                        ? "Hint 1: Sorot Bidak"
                        : hintStage === 1
                        ? "Hint 2: Tunjukkan Panah"
                        : "Panah Aktif"}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (ttsEnabled) {
                          speakIndonesian(activeCard.hint, { muted: soundMuted });
                        }
                      }}
                      disabled={!ttsEnabled}
                      className="inline-flex items-center gap-1 rounded-md border border-[#d8d2c9] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#525b6c] hover:bg-[#f1ede8] disabled:opacity-50"
                    >
                      <Volume2 className="h-3.5 w-3.5" />
                      Bacakan Petunjuk
                    </button>
                  </>
                ) : retryReview ? (
                    <button
                      type="button"
                      onClick={() => void finalizeCard(retryReview.card, retryReview.clean, retryReview.hint)}
                      className="rounded-md bg-[#a73a44] px-4 py-2 text-xs font-bold text-white"
                    >
                      Coba Simpan Lagi
                    </button>
                ) : (
                    <button
                      type="button"
                      disabled={reviewSaving}
                      onClick={async () => {
                        await fetchCards();
                        setActiveCardId(null);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-md bg-[#c04954] px-4 py-2 text-xs font-bold text-white hover:bg-[#a73a44]"
                    >
                      Lanjut Kartu Berikutnya
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => resetBoardForCard(activeCard)}
                className="inline-flex items-center gap-1 rounded-md border border-[#d8d2c9] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#525b6c] hover:bg-[#f1ede8]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Ulang Posisi
              </button>
            </div>
          </div>

          {/* Right: Queue & Mastered List */}
          <div className="space-y-4">
            {data && data.dueCards.length === 0 && data.upcomingCards.length > 0 && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-950">
                <p className="font-bold">
                  Semua kartu jatuh tempo hari ini sudah selesai!
                </p>
                <p className="mt-1">
                  Kamu sedang melihat kartu terjadwal (latihan awal) agar ingatan makin
                  tajam.
                </p>
              </div>
            )}

            <section className="rounded-xl border border-[#e4dfd8] bg-white p-4">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-bold text-[#161b26]">
                  Antrean Latihan ({queue.length})
                </h3>
                {data && data.upcomingCards.length > 0 && data.dueCards.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setPracticeUpcoming((v) => !v)}
                    className="text-xs font-semibold text-[#c04954] hover:underline"
                  >
                    {practiceUpcoming ? "Hanya Jatuh Tempo" : "Tampilkan Semua"}
                  </button>
                )}
              </div>
              <div className="mt-3 max-h-64 space-y-2 overflow-y-auto pr-1">
                {queue.map((c) => {
                  const isDue = new Date(c.nextReviewAt).getTime() <= Date.now();
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setActiveCardId(c.id)}
                      className={`flex w-full items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left transition-colors ${
                        activeCard.id === c.id
                          ? "border-[#c04954] bg-[#fdf2f3]"
                          : "border-[#eee9e2] bg-[#faf8f5] hover:bg-[#f1ede8]"
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-[#161b26]">
                          {c.sourceLabel}
                        </p>
                        <p className="mt-0.5 flex items-center gap-1.5 text-xs text-[#667085]">
                          <CalendarClock className="h-3 w-3" />
                          {isDue
                            ? "Siap diulang sekarang"
                            : `Jadwal: ${new Date(c.nextReviewAt).toLocaleDateString(
                                "id-ID",
                                { day: "numeric", month: "short" }
                              )}`}
                        </p>
                      </div>
                      <span className="shrink-0 rounded bg-white px-2 py-0.5 text-xs font-bold text-[#525b6c] tabular-nums">
                        T{c.stage} · {c.cleanStreak}/2
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Mastered Archive */}
            <section className="rounded-xl border border-[#e4dfd8] bg-white p-4">
              <div className="flex items-center gap-2">
                <Award className="h-4 w-4 text-emerald-600" />
                <h3 className="font-display text-sm font-bold text-[#161b26]">
                  Arsip Mastered ({data?.masteredCards.length ?? 0})
                </h3>
              </div>
              {!data || data.masteredCards.length === 0 ? (
                <p className="mt-2 text-xs text-[#667085]">
                  Selesaikan kartu 2x berturut-turut tanpa Hint untuk memindahkannya ke
                  arsip Mastered.
                </p>
              ) : (
                <div className="mt-2.5 max-h-44 space-y-1.5 overflow-y-auto pr-1">
                  {data.masteredCards.map((c) => (
                    <div
                      key={c.id}
                      className="flex items-center justify-between rounded-lg bg-emerald-50/70 px-3 py-2 text-xs"
                    >
                      <span className="truncate font-semibold text-emerald-950">
                        {c.sourceLabel}
                      </span>
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
