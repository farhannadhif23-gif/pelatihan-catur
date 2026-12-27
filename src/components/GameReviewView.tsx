"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Chess, type PieceSymbol } from "chess.js";
import {
  AlertCircle,
  BarChart3,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  FileUp,
  History,
  Lightbulb,
  Play,
  RotateCcw,
  Square,
  Volume2,
} from "lucide-react";
import { ChessBoard } from "@/components/ChessBoard";
import { Button } from "@/components/ui/Button";
import { playChessSfx, speakIndonesian } from "@/lib/audio-manager";
import {
  analyzeFullGameWithStockfish,
  cpToWinPct,
  validateAndParsePgn,
} from "@/lib/game-analyzer";
import type { AnalyzedGameSummary } from "@/lib/game-summary";
import { shouldHandleGameReviewArrow } from "@/lib/game-review-keys";
import { useSsci } from "@/lib/store";
import {
  GAME_MOVE_CLASS_META,
  type AnalyzedGameRecord,
  type BoardArrow,
  type BoardHighlight,
  type GameReviewPly,
} from "@/types/ssci";

export interface IncomingGameForReview {
  pgn: string;
  opponentName: string;
  botLevel?: number;
  playerColor: "white" | "black";
  result?: "win" | "loss" | "draw";
  source: "bot" | "pgn_import";
  autoStart?: boolean;
}

interface GameReviewViewProps {
  incomingGame?: IncomingGameForReview | null;
  onClearIncoming?: () => void;
  onOpenSrs?: () => void;
  active?: boolean;
}

const SAMPLE_PGN = `[Event "Latihan Pembukaan Italia SSCI"]
[White "Siswa SSCI"]
[Black "Bot Penantang"]
[Result "1-0"]

1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 Nf6 5. d4 exd4 6. cxd4 Bb4+ 7. Bd2 Bxd2+ 8. Nbxd2 d5 9. exd5 Nxd5 10. Qb3 Nce7 11. O-O O-O 12. Rfe1 c6 13. Ne4 Rb8 14. Nc5 b6 15. Nd3 Be6 16. Nde5`;

export function GameReviewView({
  incomingGame,
  onClearIncoming,
  onOpenSrs,
  active = true,
}: GameReviewViewProps) {
  const {
    activeStudent,
    soundMuted,
    ttsEnabled,
    boardTheme,
    recordRetryBlunderSolved,
    syncAiQuotaFromServer,
  } = useSsci();
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
      abortRef.current?.abort();
    };
  }, []);

  const [subTab, setSubTab] = useState<"analyze" | "history">("analyze");
  const [pgnInput, setPgnInput] = useState(incomingGame?.pgn ?? "");
  const [opponentName, setOpponentName] = useState(
    incomingGame?.opponentName ?? "Partai Turnamen / Eksternal"
  );
  const [playerColor, setPlayerColor] = useState<"white" | "black">(
    incomingGame?.playerColor ?? "white"
  );
  const [pgnError, setPgnError] = useState<string | null>(null);

  const [analyzing, setAnalyzing] = useState(false);
  const [progress, setProgress] = useState<{ cur: number; total: number }>({
    cur: 0,
    total: 0,
  });
  const abortRef = useRef<AbortController | null>(null);

  const [activeGame, setActiveGame] = useState<AnalyzedGameRecord | null>(null);
  const [srsNotice, setSrsNotice] = useState<string | null>(null);
  const [pendingGame, setPendingGame] = useState<AnalyzedGameRecord | null>(null);
  const [gameSaving, setGameSaving] = useState(false);
  const [gameSaveFailed, setGameSaveFailed] = useState(false);
  const [historyFailed, setHistoryFailed] = useState(false);
  const [historyGames, setHistoryGames] = useState<AnalyzedGameSummary[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  // Board cursor: 0 = initial position, 1..N = after ply i
  const [plyCursor, setPlyCursor] = useState(0);

  // Interactive "Retry Blunder" mode
  const [retryModePly, setRetryModePly] = useState<GameReviewPly | null>(null);
  const [retryHintStage, setRetryHintStage] = useState<0 | 1 | 2>(0);
  const [retryFeedback, setRetryFeedback] = useState<{
    type: "ok" | "err" | "info";
    text: string;
  } | null>(null);

  // AI Coach explanation state
  const [aiLoading, setAiLoading] = useState(false);
  const [aiCard, setAiCard] = useState<{
    headline: string;
    explanation: string;
    tip: string;
    cached?: boolean;
  } | null>(null);

  const fetchHistory = useCallback(async () => {
    setLoadingHistory(true);
    try {
      const res = await fetch(
        `/api/games?studentId=${encodeURIComponent(activeStudent.id)}&view=summary`,
        { cache: "no-store" }
      );
      if (res.ok) {
        const data = (await res.json()) as { games: AnalyzedGameSummary[] };
        setHistoryGames(data.games ?? []);
        setHistoryFailed(false);
      } else {
        setHistoryFailed(true);
      }
    } catch {
      setHistoryFailed(true);
    } finally {
      setLoadingHistory(false);
    }
  }, [activeStudent.id]);

  useEffect(() => {
    fetchHistory();
  }, [fetchHistory]);

  const persistAnalysis = useCallback(async (localGame: AnalyzedGameRecord) => {
    setGameSaving(true);
    setGameSaveFailed(false);
    try {
      const response = await fetch("/api/games", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": localGame.id },
        body: JSON.stringify(localGame),
      });
      if (!response.ok) throw new Error("Analysis save failed");
      const payload = await response.json() as { game: AnalyzedGameRecord; srsCardsCreated: number };
      setActiveGame((current) => current?.id === localGame.id ? payload.game : current);
      setPendingGame(null);
      if (payload.srsCardsCreated > 0) {
        setSrsNotice(payload.srsCardsCreated + " posisi blunder ditambahkan ke Latihan Ulang.");
      }
      void fetchHistory();
    } catch {
      setGameSaveFailed(true);
    } finally {
      setGameSaving(false);
    }
  }, [fetchHistory]);

  const runAnalysis = useCallback(
    async (opts: {
      pgn: string;
      opponent: string;
      color: "white" | "black";
      source: "bot" | "pgn_import";
      botLevel?: number;
      result?: "win" | "loss" | "draw";
    }) => {
      const check = validateAndParsePgn(opts.pgn);
      if (!check.valid) {
        setPgnError(check.error ?? "PGN tidak valid.");
        return;
      }

      setPgnError(null);
      setSrsNotice(null);
      setAiCard(null);
      setRetryModePly(null);
      setAnalyzing(true);
      setProgress({ cur: 0, total: check.moveCount });

      const controller = new AbortController();
      abortRef.current = controller;

      try {
        const analyzed = await analyzeFullGameWithStockfish({
          pgn: check.normalizedPgn,
          studentId: activeStudent.id,
          source: opts.source,
          opponentName: opts.opponent || "Lawan Eksternal",
          botLevel: opts.botLevel,
          playerColor: opts.color,
          result: opts.result,
          signal: controller.signal,
          onProgress: (cur, total) => setProgress({ cur, total }),
        });

        const localGame: AnalyzedGameRecord = {
          ...analyzed,
          id: crypto.randomUUID(),
          createdAt: new Date().toISOString(),
        };
        setPendingGame(localGame);
        setActiveGame(localGame);
        setPlyCursor(localGame.plies.length);
        setSubTab("analyze");
        playChessSfx("success", soundMuted);
        await persistAnalysis(localGame);
      } catch (err) {
        setPgnError(
          err instanceof Error ? err.message : "Gagal menganalisis partai."
        );
      } finally {
        setAnalyzing(false);
        abortRef.current = null;
      }
    },
    [activeStudent.id, persistAnalysis, soundMuted]
  );

  // Auto-analyze when launched from PracticeBotView!
  const lastIncomingPgnRef = useRef<string | null>(null);
  useEffect(() => {
    if (incomingGame && incomingGame.pgn && incomingGame.pgn !== lastIncomingPgnRef.current) {
      lastIncomingPgnRef.current = incomingGame.pgn;
      setPgnInput(incomingGame.pgn);
      setOpponentName(incomingGame.opponentName);
      setPlayerColor(incomingGame.playerColor);
      if (incomingGame.autoStart) {
        runAnalysis({
          pgn: incomingGame.pgn,
          opponent: incomingGame.opponentName,
          color: incomingGame.playerColor,
          source: incomingGame.source,
          botLevel: incomingGame.botLevel,
          result: incomingGame.result,
        });
        onClearIncoming?.();
      }
    }
  }, [incomingGame, onClearIncoming, runAnalysis]);

  const currentPly: GameReviewPly | null = useMemo(() => {
    if (!activeGame || plyCursor <= 0) return null;
    return activeGame.plies[plyCursor - 1] ?? null;
  }, [activeGame, plyCursor]);

  const currentFen = useMemo(() => {
    if (retryModePly) return retryModePly.fenBefore;
    if (!activeGame) return new Chess().fen();
    if (plyCursor <= 0) {
      return activeGame.plies[0]?.fenBefore ?? new Chess().fen();
    }
    return activeGame.plies[plyCursor - 1]?.fenAfter ?? new Chess().fen();
  }, [activeGame, plyCursor, retryModePly]);

  const currentEvalCp = useMemo(() => {
    if (retryModePly) return retryModePly.evalBeforeCp;
    if (!activeGame || plyCursor <= 0) return 20;
    return activeGame.plies[plyCursor - 1]?.evalAfterCp ?? 0;
  }, [activeGame, plyCursor, retryModePly]);

  const boardArrows: BoardArrow[] = useMemo(() => {
    if (retryModePly) {
      if (retryHintStage >= 2 && retryModePly.bestMoveUci.length >= 4) {
        return [
          {
            from: retryModePly.bestMoveUci.slice(0, 2),
            to: retryModePly.bestMoveUci.slice(2, 4),
            color: "green",
          },
        ];
      }
      return [];
    }
    if (!currentPly) return [];
    const list: BoardArrow[] = [];
    if (
      (currentPly.classification === "blunder" ||
        currentPly.classification === "mistake" ||
        currentPly.classification === "inaccuracy") &&
      currentPly.bestMoveUci.length >= 4
    ) {
      list.push({
        from: currentPly.bestMoveUci.slice(0, 2),
        to: currentPly.bestMoveUci.slice(2, 4),
        color: "green",
      });
    }
    return list;
  }, [currentPly, retryModePly, retryHintStage]);

  const boardHighlights: BoardHighlight[] = useMemo(() => {
    if (retryModePly && retryHintStage >= 1 && retryModePly.bestMoveUci.length >= 2) {
      return [{ square: retryModePly.bestMoveUci.slice(0, 2), color: "yellow" }];
    }
    return [];
  }, [retryModePly, retryHintStage]);

  const playerMistakesAndBlunders = useMemo(() => {
    if (!activeGame) return [];
    const side = activeGame.playerColor === "white" ? "w" : "b";
    return activeGame.plies.filter(
      (p) =>
        p.color === side &&
        (p.classification === "blunder" || p.classification === "mistake")
    );
  }, [activeGame]);

  function startRetryBlunder(ply: GameReviewPly) {
    setRetryModePly(ply);
    setRetryHintStage(0);
    setRetryFeedback({
      type: "info",
      text: `Di langkah ke-${ply.moveNumber}, kamu sempat memainkan ${ply.movePlayedSan} (${
        GAME_MOVE_CLASS_META[ply.classification].label
      }). Coba temukan langkah terbaik Stockfish di papan!`,
    });
    setPlyCursor(ply.ply);
  }

  function handleRetryMove(from: string, to: string, promotion?: PieceSymbol): boolean {
    if (!retryModePly || !activeGame) return false;
    const uci = `${from}${to}${promotion ?? ""}`;
    const expected = retryModePly.bestMoveUci;

    // Accept exact best move OR any legal move that immediately delivers checkmate
    let isAltMate = false;
    try {
      const c = new Chess(retryModePly.fenBefore);
      c.move({ from, to, promotion: promotion ?? "q" });
      if (c.isCheckmate()) isAltMate = true;
    } catch {
      return false;
    }

    if (uci === expected || uci.slice(0, 4) === expected.slice(0, 4) || isAltMate) {
      playChessSfx("brilliant", soundMuted);
      setRetryFeedback({
        type: "ok",
        text: `Luar biasa! ${retryModePly.bestMoveSan} adalah langkah terbaik! Kamu mendapat +15 XP.`,
      });
      if (ttsEnabled) {
        speakIndonesian(
          `Luar biasa! Langkah ${retryModePly.bestMoveSan} adalah perbaikan yang sangat tepat!`,
          { muted: soundMuted }
        );
      }

      // Update local state + server DB
      const targetPlyNum = retryModePly.ply;
      setActiveGame((prev) =>
        prev
          ? {
              ...prev,
              plies: prev.plies.map((p) =>
                p.ply === targetPlyNum ? { ...p, retrySolved: true } : p
              ),
            }
          : prev
      );
      recordRetryBlunderSolved(15);

      fetch(`/api/games/${encodeURIComponent(activeGame.id)}/retry`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ply: targetPlyNum,
          studentId: activeStudent.id,
        }),
      }).catch(() => {});

      if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
      retryTimerRef.current = setTimeout(() => {
        setRetryModePly(null);
      }, 1500);
      return true;
    }

    playChessSfx("error", soundMuted);
    setRetryFeedback({
      type: "err",
      text: `Belum tepat! Kamu masih menghindari blunder ${retryModePly.movePlayedSan}, coba cari langkah yang lebih tajam atau klik Hint.`,
    });
    return false;
  }

  async function askAiCoach(mode: "move" | "summary") {
    if (!activeGame) return;
    setAiLoading(true);
    try {
      const targetPly = currentPly ?? playerMistakesAndBlunders[0] ?? activeGame.plies[0];
      const payload =
        mode === "move" && targetPly
          ? {
              mode: "move",
              studentName: activeStudent.name,
              analysis: {
                moveSan: targetPly.movePlayedSan,
                moveUci: targetPly.movePlayedUci,
                fenBefore: targetPly.fenBefore,
                fenAfter: targetPly.fenAfter,
                evalBeforeCp: targetPly.evalBeforeCp,
                evalAfterCp: targetPly.evalAfterCp,
                deltaCp: -targetPly.cpl,
                classification:
                  targetPly.classification === "blunder"
                    ? "Blunder"
                    : targetPly.classification === "mistake"
                    ? "Kesalahan"
                    : targetPly.classification === "inaccuracy"
                    ? "Kurang Tepat"
                    : targetPly.classification === "good"
                    ? "Langkah Bagus"
                    : "Langkah Terbaik",
                bestMoveSan: targetPly.bestMoveSan,
                bestMoveUci: targetPly.bestMoveUci,
                pvSan: [targetPly.bestMoveSan],
                facts: [
                  `Langkah ${targetPly.movePlayedSan} kehilangan sekitar ${(
                    targetPly.cpl / 100
                  ).toFixed(1)} pion dibandingkan ${targetPly.bestMoveSan}.`,
                ],
              },
            }
          : {
              mode: "summary",
              studentName: activeStudent.name,
              gameResultText: `Hasil vs ${activeGame.opponentName}: Akurasi ${activeGame.playerAccuracy}% (${activeGame.blunderCount} Blunder, ${activeGame.mistakeCount} Kesalahan)`,
              history: activeGame.plies
                .filter(
                  (p) =>
                    p.color === (activeGame.playerColor === "white" ? "w" : "b")
                )
                .map((p) => ({
                  moveSan: p.movePlayedSan,
                  moveUci: p.movePlayedUci,
                  fenBefore: p.fenBefore,
                  fenAfter: p.fenAfter,
                  evalBeforeCp: p.evalBeforeCp,
                  evalAfterCp: p.evalAfterCp,
                  deltaCp: -p.cpl,
                  classification:
                    p.classification === "blunder"
                      ? "Blunder"
                      : p.classification === "mistake"
                      ? "Kesalahan"
                      : p.classification === "best" || p.classification === "brilliant"
                      ? "Langkah Terbaik"
                      : "Langkah Bagus",
                  bestMoveSan: p.bestMoveSan,
                  bestMoveUci: p.bestMoveUci,
                  pvSan: [p.bestMoveSan],
                  facts: [`CPL: ${p.cpl}cp`],
                })),
            };

      const res = await fetch("/api/ai-coach", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as {
        headline?: string;
        explanation?: string;
        tip?: string;
        cached?: boolean;
        quota?: { used: number; limit: number };
      };
      if (data.quota) {
        syncAiQuotaFromServer(data.quota.used, data.quota.limit);
      }
      if (res.status === 429) {
        const lim = data.quota?.limit ?? activeStudent.aiCoachDailyLimit;
        setAiCard({
          headline: "Kuota AI Coach Hari Ini Sudah Habis",
          explanation: `Kamu sudah memakai ${lim}/${lim} kuota harian Coach Pipo. Kuota diisi ulang otomatis besok (WIB).`,
          tip: "Tetap gunakan grafik evaluasi Stockfish & tombol Coba Perbaiki Blunder secara gratis!",
        });
      } else if (res.ok && data.headline && data.explanation) {
        setAiCard({
          headline: data.headline,
          explanation: data.explanation,
          tip: data.tip ?? "Terus berlatih setiap hari!",
          cached: data.cached,
        });
      } else {
        setAiCard({
          headline: "Pipo sedang istirahat",
          explanation:
            "Layanan Coach Pipo sedang terganggu. Coba lagi beberapa saat, ya.",
          tip: "Sementara itu, gunakan tombol Hint atau grafik evaluasi untuk mempelajari langkah ini.",
        });
      }
    } catch {
      setAiCard({
        headline: "Pipo sedang istirahat",
        explanation: "Koneksi ke Coach Pipo terputus. Periksa internetmu lalu coba lagi.",
        tip: "Sementara itu, gunakan tombol Hint atau grafik evaluasi untuk mempelajari langkah ini.",
      });
    } finally {
      setAiLoading(false);
    }
  }

  function handlePgnFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result ?? "");
      setPgnInput(text);
      setPgnError(null);
    };
    reader.readAsText(file);
  }

  // Keyboard arrow navigation
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (!activeGame || retryModePly) return;
      const target = e.target instanceof HTMLElement ? e.target : null;
      if (
        !shouldHandleGameReviewArrow({
          active,
          key: e.key,
          targetTag: target?.tagName,
          dialogOpen: Boolean(document.querySelector("dialog[open]")),
        })
      ) {
        return;
      }
      if (e.key === "ArrowLeft") {
        setPlyCursor((c) => Math.max(0, c - 1));
      } else if (e.key === "ArrowRight") {
        setPlyCursor((c) => Math.min(activeGame.plies.length, c + 1));
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, activeGame, retryModePly]);

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-ssci-border pb-4">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-ssci-ink">
            Analisis Partai Otomatis
          </h1>
          <p className="mt-1 text-sm text-ssci-muted">
            Evaluasi setiap langkah pakai Stockfish WASM + AI Coach Pipo, lalu perbaiki
            blunder-mu langsung di papan!
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-pressed={subTab === "analyze"}
            onClick={() => setSubTab("analyze")}
            className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-2 text-sm font-semibold transition-colors ${
              subTab === "analyze"
                ? "bg-ssci-rose text-white"
                : "border border-ssci-border-strong bg-white text-ssci-muted hover:bg-ssci-subtle-bg"
            }`}
          >
            <BarChart3 className="h-4 w-4" />
            Analisis &amp; Import PGN
          </button>
          <button
            type="button"
            aria-pressed={subTab === "history"}
            onClick={() => {
              setSubTab("history");
              fetchHistory();
            }}
            className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-2 text-sm font-semibold transition-colors ${
              subTab === "history"
                ? "bg-ssci-rose text-white"
                : "border border-ssci-border-strong bg-white text-ssci-muted hover:bg-ssci-subtle-bg"
            }`}
          >
            <History className="h-4 w-4" />
            Riwayat ({historyGames.length})
          </button>
        </div>
      </header>

      {subTab === "history" && historyFailed && (
        <div className="flex flex-wrap items-center gap-2">
          <p role="alert" className="text-sm text-ssci-danger">Riwayat belum berhasil dimuat.</p>
          <button type="button" onClick={() => void fetchHistory()} className="rounded-md border border-ssci-border-strong px-3 py-2 text-xs font-semibold">Muat Ulang</button>
        </div>
      )}
      {subTab === "history" && (
        <section className="rounded-xl border border-ssci-border bg-white p-5">
          <h2 className="font-display text-base font-bold text-ssci-ink">
            Riwayat Partai Dianalisis — {activeStudent.name}
          </h2>
          {loadingHistory ? (
            <p className="mt-4 text-sm text-ssci-subtle">Memuat riwayat partai...</p>
          ) : historyGames.length === 0 ? (
            <div className="mt-4 rounded-lg border border-dashed border-ssci-border-strong bg-ssci-canvas p-6 text-center text-sm text-ssci-muted">
              Belum ada partai yang dianalisis. Main lawan Bot lalu klik{" "}
              <strong>Analisis Partaiku</strong>, atau tempel PGN dari Lichess/Chess.com!
            </div>
          ) : (
            <div className="mt-4 divide-y divide-ssci-border">
              {historyGames.map((g) => {
                return (
                  <div
                    key={g.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3"
                  >
                    <div>
                      <p className="text-sm font-bold text-ssci-ink">
                        vs {g.opponentName}{" "}
                        <span className="ml-1 rounded bg-ssci-subtle-bg px-1.5 py-0.5 text-xs font-semibold text-ssci-muted">
                          {g.playerColor === "white" ? "Putih" : "Hitam"}
                        </span>
                      </p>
                      <p className="mt-0.5 text-xs text-ssci-subtle">
                        {new Date(g.createdAt).toLocaleString("id-ID")} · {g.plyCount}{" "}
                        langkah · Blunder: {g.blunderCount} · Perbaikan selesai:{" "}
                        {g.retriesSolved}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="rounded-md bg-[var(--illust-ecfdf3)] px-2.5 py-1 text-xs font-extrabold text-[var(--illust-15803d)] tabular-nums">
                        Akurasi {g.playerAccuracy}%
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          void fetch(
                            `/api/games/${encodeURIComponent(g.id)}?studentId=${encodeURIComponent(activeStudent.id)}`,
                            { cache: "no-store" }
                          )
                            .then(async (res) => {
                              if (!res.ok) throw new Error("load failed");
                              const data = (await res.json()) as { game: AnalyzedGameRecord };
                              setActiveGame(data.game);
                              setPlyCursor(data.game.plies.length);
                              setRetryModePly(null);
                              setSubTab("analyze");
                            })
                            .catch(() => setHistoryFailed(true));
                        }}
                        className="rounded-md bg-ssci-ink px-3 py-1.5 text-xs font-semibold text-white hover:bg-ssci-ink-hover"
                      >
                        Buka Review
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {subTab === "analyze" && (
        <>
          {/* PGN Import / Quick Analyze Panel */}
          <section className="rounded-xl border border-ssci-border bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-sm font-bold text-ssci-ink">
                  Tempel atau Upload PGN (Lichess / Chess.com / Turnamen OTB)
                </h2>
                <p className="text-xs text-ssci-subtle">
                  Analisis berjalan 100% di browser dengan Stockfish WASM dan divalidasi aturan
                  FIDE.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setPgnInput(SAMPLE_PGN);
                    setOpponentName("Bot Penantang (Contoh Italia)");
                    setPlayerColor("white");
                    setPgnError(null);
                  }}
                  className="rounded-md border border-ssci-border-strong bg-ssci-canvas px-2.5 py-1.5 text-xs font-semibold text-ssci-muted hover:bg-ssci-subtle-bg"
                >
                  Pakai Contoh PGN
                </button>
                <label
                  htmlFor="pgn-upload-input"
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-ssci-border-strong bg-white px-2.5 py-1.5 text-xs font-semibold text-ssci-ink hover:bg-ssci-subtle-bg"
                >
                  <FileUp className="h-3.5 w-3.5" />
                  Upload .pgn
                  <input
                    id="pgn-upload-input"
                    type="file"
                    accept=".pgn,.txt"
                    onChange={handlePgnFileUpload}
                    className="sr-only"
                  />
                </label>
              </div>
            </div>

            <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_200px_160px]">
              <textarea
                id="pgn-text-input"
                aria-label="Notasi PGN"
                rows={3}
                value={pgnInput}
                onChange={(e) => setPgnInput(e.target.value)}
                placeholder="Tempel notasi PGN di sini, misal: 1. e4 e5 2. Nf3 Nc6 3. Bc4 ..."
                className="w-full rounded-lg border border-ssci-border-strong bg-ssci-canvas p-2.5 font-mono text-xs text-ssci-ink focus-visible:border-ssci-rose focus-visible:outline-2 focus-visible:outline-ssci-rose"
              />
              <div className="space-y-2">
                <label
                  htmlFor="pgn-opponent-input"
                  className="block text-xs font-semibold text-ssci-muted"
                >
                  Nama Lawan / Acara
                  <input
                    id="pgn-opponent-input"
                    type="text"
                    value={opponentName}
                    onChange={(e) => setOpponentName(e.target.value)}
                    className="mt-1 w-full rounded-md border border-ssci-border-strong bg-white px-2.5 py-1.5 text-xs text-ssci-ink"
                  />
                </label>
                <label
                  htmlFor="pgn-color-select"
                  className="block text-xs font-semibold text-ssci-muted"
                >
                  Warna Saya
                  <select
                    id="pgn-color-select"
                    value={playerColor}
                    onChange={(e) =>
                      setPlayerColor(e.target.value as "white" | "black")
                    }
                    className="mt-1 w-full rounded-md border border-ssci-border-strong bg-white px-2.5 py-1.5 text-xs text-ssci-ink"
                  >
                    <option value="white">Putih (White)</option>
                    <option value="black">Hitam (Black)</option>
                  </select>
                </label>
              </div>
              <div className="flex flex-col justify-end gap-2">
                {!analyzing ? (
                  <Button
                    onClick={() =>
                      runAnalysis({
                        pgn: pgnInput,
                        opponent: opponentName,
                        color: playerColor,
                        source: "pgn_import",
                      })
                    }
                  >
                    <Play className="h-4 w-4" />
                    Analisis Sekarang
                  </Button>
                ) : (
                  <button
                    type="button"
                    onClick={() => abortRef.current?.abort()}
                    className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg bg-ssci-ink px-4 py-2 text-sm font-bold text-white hover:bg-ssci-ink-hover"
                  >
                    <Square className="h-3.5 w-3.5" />
                    Batalkan
                  </button>
                )}
              </div>
            </div>

            {analyzing && (
              <div className="mt-3 rounded-lg bg-ssci-rose-soft p-3">
                <div className="flex items-center justify-between text-xs font-semibold text-ssci-rose-ink">
                  <span>
                    Menganalisis langkah {progress.cur} / {progress.total} dengan Stockfish
                    WASM...
                  </span>
                  <span className="tabular-nums">
                    {progress.total > 0
                      ? Math.min(100, Math.round((progress.cur / progress.total) * 100))
                      : 0}
                    %
                  </span>
                </div>
                <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-white">
                  <div
                    className="h-full rounded-full bg-ssci-rose transition-[width] duration-200"
                    style={{
                      width: `${
                        progress.total > 0
                          ? Math.min(100, Math.round((progress.cur / progress.total) * 100))
                          : 5
                      }%`,
                    }}
                  />
                </div>
              </div>
            )}

            {pgnError && (
              <div className="mt-3 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-800">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{pgnError}</span>
              </div>
            )}

            {pendingGame?.studentId === activeStudent.id && (
              <div className="flex flex-wrap items-center gap-2">
                <p role="status" className="text-xs text-ssci-muted">
                  {gameSaving ? "Menyimpan hasil analisis…" : "Hasil belum tersimpan. Analisis masih tersedia di layar ini."}
                </p>
                {gameSaveFailed && <button type="button" onClick={() => void persistAnalysis(pendingGame)}
                  className="rounded-md border border-ssci-border-strong px-3 py-2 text-xs font-semibold">
                  Coba Simpan Lagi
                </button>}
              </div>
            )}
            {srsNotice && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-900">
                <span>{srsNotice}</span>
                {onOpenSrs && (
                  <button
                    type="button"
                    onClick={onOpenSrs}
                    className="rounded-md bg-emerald-700 px-3 py-1 text-xs font-bold text-white hover:bg-emerald-800"
                  >
                    Buka Bank Latihan Ulang →
                  </button>
                )}
              </div>
            )}
          </section>

          {/* Active Game Review Split View */}
          {activeGame && (
            <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,510px)_1fr]">
              {/* Left: Board + Controls + Eval Chart */}
              <div className="space-y-4">
                <div className="rounded-xl border border-ssci-border bg-white p-4">
                  {retryModePly && (
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-950">
                      <span>
                        Mode Perbaiki Blunder — Langkah {retryModePly.moveNumber} (
                        {retryModePly.color === "w" ? "Putih" : "Hitam"})
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setRetryModePly(null);
                          setRetryFeedback(null);
                        }}
                        className="rounded bg-white px-2 py-0.5 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                      >
                        Keluar Mode Perbaikan
                      </button>
                    </div>
                  )}

                  <ChessBoard
                    fen={currentFen}
                    orientation={activeGame.playerColor}
                    boardTheme={boardTheme}
                    interactive={Boolean(retryModePly)}
                    allowedColor={retryModePly ? retryModePly.color : "both"}
                    showEvalBar
                    evalCp={currentEvalCp}
                    arrows={boardArrows}
                    highlights={boardHighlights}
                    lastMove={
                      !retryModePly && currentPly && currentPly.movePlayedUci.length >= 4
                        ? {
                            from: currentPly.movePlayedUci.slice(0, 2),
                            to: currentPly.movePlayedUci.slice(2, 4),
                          }
                        : null
                    }
                    onMove={handleRetryMove}
                  />

                  {retryModePly ? (
                    <div className="mt-3 space-y-2">
                      {retryFeedback && (
                        <div
                          className={`rounded-lg p-2.5 text-xs font-semibold ${
                            retryFeedback.type === "ok"
                              ? "bg-emerald-50 text-emerald-900"
                              : retryFeedback.type === "err"
                              ? "bg-rose-50 text-rose-900"
                              : "bg-ssci-canvas text-ssci-ink"
                          }`}
                        >
                          {retryFeedback.text}
                        </div>
                      )}
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setRetryHintStage((s) => (s < 2 ? ((s + 1) as 1 | 2) : 2))
                          }
                          className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-ssci-border-strong bg-white px-3 py-1.5 text-xs font-semibold text-ssci-ink hover:bg-ssci-subtle-bg"
                        >
                          <Lightbulb className="h-3.5 w-3.5 text-amber-600" />
                          {retryHintStage === 0
                            ? "Hint 1: Sorot Bidak"
                            : retryHintStage === 1
                            ? "Hint 2: Tunjukkan Panah"
                            : `Jawaban: ${retryModePly.bestMoveSan}`}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-3 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setPlyCursor(0)}
                          className="rounded-md border border-ssci-border-strong p-1.5 text-ssci-muted hover:bg-ssci-subtle-bg"
                          aria-label="Langkah awal"
                        >
                          <ChevronsLeft className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setPlyCursor((c) => Math.max(0, c - 1))}
                          className="rounded-md border border-ssci-border-strong p-1.5 text-ssci-muted hover:bg-ssci-subtle-bg"
                          aria-label="Langkah sebelumnya"
                        >
                          <ChevronLeft className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setPlyCursor((c) => Math.min(activeGame.plies.length, c + 1))
                          }
                          className="rounded-md border border-ssci-border-strong p-1.5 text-ssci-muted hover:bg-ssci-subtle-bg"
                          aria-label="Langkah berikutnya"
                        >
                          <ChevronRight className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setPlyCursor(activeGame.plies.length)}
                          className="rounded-md border border-ssci-border-strong p-1.5 text-ssci-muted hover:bg-ssci-subtle-bg"
                          aria-label="Langkah terakhir"
                        >
                          <ChevronsRight className="h-4 w-4" />
                        </button>
                      </div>
                      <span className="font-mono text-xs font-semibold text-ssci-muted tabular-nums">
                        Langkah {plyCursor} / {activeGame.plies.length}
                      </span>
                    </div>
                  )}
                </div>

                {/* Interactive Evaluation Chart */}
                <div className="rounded-xl border border-ssci-border bg-white p-4">
                  <div className="mb-2 flex items-center justify-between">
                    <p className="text-xs font-bold text-ssci-ink">
                      Grafik Evaluasi (Klik titik untuk lompat ke langkah)
                    </p>
                    <span className="text-xs text-ssci-subtle">
                      Atas = Putih unggul · Bawah = Hitam unggul
                    </span>
                  </div>
                  <svg
                    viewBox={`0 0 ${Math.max(activeGame.plies.length * 14, 140)} 84`}
                    className="h-24 w-full overflow-visible rounded-lg bg-ssci-canvas"
                    role="img"
                    aria-label="Grafik evaluasi partai"
                  >
                    <line
                      x1={0}
                      y1={42}
                      x2={Math.max(activeGame.plies.length * 14, 140)}
                      y2={42}
                      stroke="var(--illust-d8d2c9)"
                      strokeDasharray="3 3"
                    />
                    {activeGame.plies.length > 1 && (
                      <polyline
                        fill="none"
                        stroke="var(--illust-c04954)"
                        strokeWidth={2}
                        points={activeGame.plies
                          .map((p, idx) => {
                            const x = idx * 14 + 7;
                            const pct = cpToWinPct(p.evalAfterCp);
                            const y = 80 - (pct / 100) * 76;
                            return `${x},${y}`;
                          })
                          .join(" ")}
                      />
                    )}
                    {activeGame.plies.map((p, idx) => {
                      const x = idx * 14 + 7;
                      const pct = cpToWinPct(p.evalAfterCp);
                      const y = 80 - (pct / 100) * 76;
                      const isActive = plyCursor === p.ply;
                      const dotColor =
                        p.classification === "blunder"
                          ? "var(--illust-e11d48)"
                          : p.classification === "mistake"
                          ? "var(--illust-ea580c)"
                          : p.classification === "brilliant"
                          ? "var(--illust-0891b2)"
                          : isActive
                          ? "var(--illust-161b26)"
                          : "var(--illust-94a3b8)";
                      return (
                        <g key={p.ply}>
                          <circle
                            cx={x}
                            cy={y}
                            r={isActive ? 5 : p.classification === "blunder" ? 4 : 2.8}
                            fill={dotColor}
                            className="cursor-pointer"
                            onClick={() => {
                              setRetryModePly(null);
                              setPlyCursor(p.ply);
                            }}
                          />
                          <foreignObject x={x - 8} y={y - 8} width={16} height={16}>
                            <button
                              type="button"
                              data-compact=""
                              className="h-4 w-4 opacity-0"
                              aria-label={`Langkah ${p.ply}`}
                              onClick={() => {
                                setRetryModePly(null);
                                setPlyCursor(p.ply);
                              }}
                            />
                          </foreignObject>
                        </g>
                      );
                    })}
                  </svg>
                </div>
              </div>

              {/* Right: Accuracy Card, Retry Blunder Queue, AI Coach & Move Table */}
              <div className="space-y-4">
                {/* Accuracy Strip */}
                <section className="rounded-xl border border-ssci-border bg-white p-4">
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <div className="rounded-lg bg-ssci-canvas p-3">
                      <p className="text-xs font-semibold text-ssci-subtle">
                        Akurasi Putih
                      </p>
                      <p className="mt-0.5 text-xl font-extrabold text-ssci-ink tabular-nums">
                        {activeGame.accuracyWhite}%
                      </p>
                    </div>
                    <div className="rounded-lg bg-ssci-canvas p-3">
                      <p className="text-xs font-semibold text-ssci-subtle">
                        Akurasi Hitam
                      </p>
                      <p className="mt-0.5 text-xl font-extrabold text-ssci-ink tabular-nums">
                        {activeGame.accuracyBlack}%
                      </p>
                    </div>
                    <div className="rounded-lg bg-emerald-50 p-3">
                      <p className="text-xs font-semibold text-emerald-800">
                        Terbaik / Brilian
                      </p>
                      <p className="mt-0.5 text-xl font-extrabold text-emerald-900 tabular-nums">
                        {activeGame.bestCount + activeGame.brilliantCount}
                      </p>
                    </div>
                    <div className="rounded-lg bg-rose-50 p-3">
                      <p className="text-xs font-semibold text-rose-800">
                        Blunder / Kesalahan
                      </p>
                      <p className="mt-0.5 text-xl font-extrabold text-rose-900 tabular-nums">
                        {activeGame.blunderCount} / {activeGame.mistakeCount}
                      </p>
                    </div>
                  </div>

                  {/* Current Ply Banner */}
                  {currentPly && (
                    <div
                      className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3"
                      style={{
                        backgroundColor:
                          GAME_MOVE_CLASS_META[currentPly.classification].bg,
                        borderColor: "var(--illust-e4dfd8)",
                      }}
                    >
                      <div>
                        <p
                          className="text-sm font-extrabold"
                          style={{
                            color:
                              GAME_MOVE_CLASS_META[currentPly.classification].color,
                          }}
                        >
                          Langkah {currentPly.moveNumber} ({currentPly.movePlayedSan}) —{" "}
                          {GAME_MOVE_CLASS_META[currentPly.classification].label}{" "}
                          {GAME_MOVE_CLASS_META[currentPly.classification].short}
                        </p>
                        <p className="mt-0.5 text-xs text-ssci-muted">
                          Rekomendasi Stockfish:{" "}
                          <strong className="font-mono text-ssci-ink">
                            {currentPly.bestMoveSan}
                          </strong>{" "}
                          (Selisih: {(currentPly.cpl / 100).toFixed(2)} pion)
                        </p>
                      </div>
                      {(currentPly.classification === "blunder" ||
                        currentPly.classification === "mistake") &&
                        !currentPly.retrySolved && (
                          <Button onClick={() => startRetryBlunder(currentPly)}>
                            <RotateCcw className="h-3.5 w-3.5" />
                            Perbaiki Langkah Ini
                          </Button>
                        )}
                    </div>
                  )}
                </section>

                {/* Retry Blunder Action List */}
                <section className="rounded-xl border border-ssci-border bg-white p-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-display text-sm font-bold text-ssci-ink">
                      Coba Perbaiki Blunder-mu! ({playerMistakesAndBlunders.length})
                    </h3>
                    <span className="text-xs font-semibold text-ssci-subtle">
                      +15 XP tiap perbaikan
                    </span>
                  </div>
                  {playerMistakesAndBlunders.length === 0 ? (
                    <p className="mt-2 text-xs text-emerald-700 font-medium">
                      Mantap! Tidak ada Blunder atau Kesalahan besar milikmu di partai ini.
                    </p>
                  ) : (
                    <div className="mt-2.5 space-y-2">
                      {playerMistakesAndBlunders.map((p) => (
                        <div
                          key={p.ply}
                          className="flex items-center justify-between gap-2 rounded-lg border border-ssci-border bg-ssci-canvas px-3 py-2"
                        >
                          <div className="text-xs">
                            <span className="font-bold text-ssci-ink">
                              Langkah {p.moveNumber}: {p.movePlayedSan}
                            </span>{" "}
                            <span
                              className="ml-1 rounded px-1.5 py-0.5 text-xs font-bold"
                              style={{
                                color: GAME_MOVE_CLASS_META[p.classification].color,
                                backgroundColor:
                                  GAME_MOVE_CLASS_META[p.classification].bg,
                              }}
                            >
                              {GAME_MOVE_CLASS_META[p.classification].label}
                            </span>
                          </div>
                          {p.retrySolved ? (
                            <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Diperbaiki
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => startRetryBlunder(p)}
                              className="rounded-md bg-ssci-rose px-2.5 py-1 text-xs font-bold text-white hover:bg-ssci-rose-hover"
                            >
                              Coba Perbaiki
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                {/* AI Coach Pipo Panel */}
                <section className="rounded-xl border border-ssci-border bg-white p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-display text-sm font-bold text-ssci-ink">
                      Penjelasan Coach Pipo (AI Cache Hemat Kuota)
                    </h3>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        disabled={aiLoading}
                        onClick={() => askAiCoach("move")}
                        className="rounded-md border border-ssci-border-strong bg-ssci-canvas px-2.5 py-1 text-xs font-semibold text-ssci-ink hover:bg-ssci-subtle-bg disabled:opacity-50"
                      >
                        Jelaskan Langkah Ini
                      </button>
                      <button
                        type="button"
                        disabled={aiLoading}
                        onClick={() => askAiCoach("summary")}
                        className="rounded-md bg-ssci-ink px-2.5 py-1 text-xs font-semibold text-white hover:bg-ssci-ink-hover disabled:opacity-50"
                      >
                        Ringkasan Partai
                      </button>
                    </div>
                  </div>
                  {aiLoading && (
                    <p className="mt-2.5 text-xs text-ssci-subtle">
                      Coach Pipo sedang memeriksa posisi...
                    </p>
                  )}
                  {aiCard && !aiLoading && (
                    <div
                      role={aiCard.headline.includes("istirahat") ? "alert" : "status"}
                      className="mt-3 rounded-lg bg-ssci-canvas p-3 text-xs space-y-1.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-bold text-ssci-ink">{aiCard.headline}</p>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {aiCard.cached && (
                            <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-xs font-bold text-emerald-800">
                              Cache Instan
                            </span>
                          )}
                          <button
                            type="button"
                            disabled={!ttsEnabled}
                            onClick={() =>
                              speakIndonesian(
                                `${aiCard.headline}. ${aiCard.explanation}. ${aiCard.tip}`,
                                { muted: soundMuted }
                              )
                            }
                            className="inline-flex items-center gap-1 rounded border border-ssci-border-strong bg-white px-2 py-0.5 text-xs font-semibold text-ssci-ink hover:bg-ssci-subtle-bg disabled:opacity-50"
                          >
                            <Volume2 className="h-3 w-3" />
                            Bacakan
                          </button>
                        </div>
                      </div>
                      <p className="text-[var(--illust-374151)] leading-relaxed">
                        {aiCard.explanation}
                      </p>
                      <p className="font-semibold text-ssci-rose-ink">{aiCard.tip}</p>
                    </div>
                  )}
                </section>

                {/* Move List */}
                <section className="rounded-xl border border-ssci-border bg-white p-4">
                  <h3 className="font-display text-sm font-bold text-ssci-ink">
                    Daftar Langkah
                  </h3>
                  <div className="mt-2.5 grid max-h-56 grid-cols-2 gap-1.5 overflow-y-auto pr-1 text-xs">
                    {activeGame.plies.map((p) => {
                      const meta = GAME_MOVE_CLASS_META[p.classification];
                      const active = plyCursor === p.ply && !retryModePly;
                      return (
                        <button
                          key={p.ply}
                          type="button"
                          onClick={() => {
                            setRetryModePly(null);
                            setPlyCursor(p.ply);
                          }}
                          className={`flex items-center justify-between rounded-md border px-2.5 py-1.5 text-left font-mono transition-colors ${
                            active
                              ? "border-ssci-rose bg-ssci-rose-soft font-bold"
                              : "border-ssci-border bg-ssci-canvas hover:bg-ssci-subtle-bg"
                          }`}
                        >
                          <span>
                            {p.color === "w" ? `${p.moveNumber}. ` : `${p.moveNumber}... `}
                            {p.movePlayedSan}
                          </span>
                          <span
                            className="rounded px-1 text-xs font-bold"
                            style={{ color: meta.color, backgroundColor: meta.bg }}
                          >
                            {meta.short}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </section>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
