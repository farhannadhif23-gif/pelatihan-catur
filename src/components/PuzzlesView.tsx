"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Chess, type PieceSymbol } from "chess.js";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Eye,
  Flame,
  Heart,
  Lightbulb,
  Play,
  RotateCcw,
  Star,
  Target,
  Timer,
  Trophy,
  Undo2,
  Zap,
} from "lucide-react";
import { ChessBoard } from "@/components/ChessBoard";
import { PipoMascot } from "@/components/PipoMascot";
import {
  ALTERNATIVE_MOVE_PENDING_TEXT,
  useAlternativeMoveCheck,
} from "@/lib/alternative-move";
import { createPausableClock } from "@/lib/main-thread";
import { buildAutoHint1 } from "@/lib/puzzle-validator";
import { playChessSound } from "@/lib/sounds";
import { useSsci } from "@/lib/store";
import {
  PUZZLE_THEME_LABELS,
  type BoardArrow,
  type BoardHighlight,
  type PipoMood,
  type PuzzleTheme,
  type TacticalPuzzle,
} from "@/types/ssci";

interface PuzzlesViewProps {
  initialTheme?: PuzzleTheme | null;
  initialPuzzleId?: string | null;
  onClearInitial?: () => void;
}

const RUSH_DURATION_SEC = 180;
const RUSH_MAX_LIVES = 3;

export function PuzzlesView({
  initialTheme,
  initialPuzzleId,
  onClearInitial,
}: PuzzlesViewProps) {
  const {
    puzzles,
    activeStudent,
    soundMuted,
    boardTheme,
    recordPuzzleAttempt,
    recordPuzzleRushScore,
  } = useSsci();

  // Only display verified/published puzzles to students
  const publishedPuzzles = useMemo(
    () =>
      puzzles.filter(
        (p) => p.status !== "draft" && p.status !== "needs_review"
      ),
    [puzzles]
  );

  const pool = publishedPuzzles.length > 0 ? publishedPuzzles : puzzles;
  const themeCounts = useMemo(() => {
    const counts = new Map<PuzzleTheme, number>();
    for (const puzzle of pool) {
      counts.set(puzzle.theme, (counts.get(puzzle.theme) ?? 0) + 1);
    }
    return counts;
  }, [pool]);

  const [mode, setMode] = useState<"rated" | "theme" | "rush">(
    initialTheme ? "theme" : "rated"
  );
  const [selectedTheme, setSelectedTheme] = useState<PuzzleTheme | "all">(
    initialTheme ?? "all"
  );
  const [difficultyFilter, setDifficultyFilter] = useState<
    "all" | "Pemula" | "Dasar" | "Menengah" | "Mahir"
  >("all");
  const [statusFilter, setStatusFilter] = useState<
    "all" | "unsolved" | "solved"
  >("all");

  // Lock activePuzzleId so rating updates while solving NEVER yank the board to another puzzle!
  const [activePuzzleId, setActivePuzzleId] = useState<string | null>(
    initialPuzzleId ?? null
  );
  const [themeIndex, setThemeIndex] = useState(0);
  const [recentAdaptiveIds, setRecentAdaptiveIds] = useState<string[]>([]);

  // Puzzle Rush (3 Menit / 3 Nyawa) state
  const [rushRunning, setRushRunning] = useState(false);
  const [rushDone, setRushDone] = useState(false);
  const [rushTimeLeft, setRushTimeLeft] = useState(RUSH_DURATION_SEC);
  const [rushLives, setRushLives] = useState(RUSH_MAX_LIVES);
  const [rushScore, setRushScore] = useState(0);
  const [rushOrder, setRushOrder] = useState<string[]>([]);
  const [rushCursor, setRushCursor] = useState(0);
  const rushScoreRef = useRef(0);
  const rushOverRef = useRef(false);
  const rushClockRef = useRef<ReturnType<typeof createPausableClock> | null>(null);
  const altCheck = useAlternativeMoveCheck();
  const cancelAltCheck = altCheck.cancel;

  const oppTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearOppTimer = useCallback(() => {
    if (oppTimerRef.current) {
      clearTimeout(oppTimerRef.current);
      oppTimerRef.current = null;
    }
  }, []);

  const stopRushTimer = useCallback(() => {
    rushClockRef.current?.stop();
    rushClockRef.current = null;
  }, []);

  useEffect(() => {
    return () => {
      clearOppTimer();
      stopRushTimer();
    };
  }, [clearOppTimer, stopRushTimer]);

  const pickNextAdaptivePuzzle = useCallback(
    (excludeIds: string[], rating: number): TacticalPuzzle | null => {
      if (pool.length === 0) return null;
      const solvedSet = new Set(activeStudent.solvedPuzzleIds);
      const excludeSet = new Set(excludeIds);

      const rank = (list: TacticalPuzzle[]) =>
        [...list].sort(
          (a, b) => Math.abs(a.rating - rating) - Math.abs(b.rating - rating)
        );

      // 1. Prefer unsolved & not recently seen
      const unsolvedFresh = pool.filter(
        (p) => !solvedSet.has(p.id) && !excludeSet.has(p.id)
      );
      if (unsolvedFresh.length > 0) return rank(unsolvedFresh)[0];

      // 2. Any unsolved
      const unsolvedAny = pool.filter((p) => !solvedSet.has(p.id));
      if (unsolvedAny.length > 0) return rank(unsolvedAny)[0];

      // 3. Not recently seen
      const fresh = pool.filter((p) => !excludeSet.has(p.id));
      if (fresh.length > 0) return rank(fresh)[0];

      return rank(pool)[0];
    },
    [pool, activeStudent.solvedPuzzleIds]
  );

  const themeQueue = useMemo(() => {
    const solvedSet = new Set(activeStudent.solvedPuzzleIds);
    return pool.filter((p) => {
      if (selectedTheme !== "all" && p.theme !== selectedTheme) return false;
      if (difficultyFilter !== "all" && p.difficulty !== difficultyFilter) {
        return false;
      }
      if (statusFilter === "unsolved" && solvedSet.has(p.id)) return false;
      if (statusFilter === "solved" && !solvedSet.has(p.id)) return false;
      return true;
    });
  }, [
    pool,
    selectedTheme,
    difficultyFilter,
    statusFilter,
    activeStudent.solvedPuzzleIds,
  ]);

  // Handle deep-link props (Daily Puzzle or Theme)
  useEffect(() => {
    if (initialPuzzleId) {
      const target = pool.find((p) => p.id === initialPuzzleId);
      if (target) {
        stopRushTimer();
        setRushRunning(false);
        setRushDone(false);
        setMode("rated");
        setActivePuzzleId(target.id);
        setRecentAdaptiveIds([target.id]);
      }
      onClearInitial?.();
      return;
    }
    if (initialTheme) {
      stopRushTimer();
      setRushRunning(false);
      setRushDone(false);
      setMode("theme");
      setSelectedTheme(initialTheme);
      setThemeIndex(0);
      const first = pool.find((p) => p.theme === initialTheme);
      setActivePuzzleId(first?.id ?? null);
      onClearInitial?.();
    }
  }, [initialPuzzleId, initialTheme, onClearInitial, pool, stopRushTimer]);

  // Initialize locked activePuzzleId once when pool loads or becomes invalid
  useEffect(() => {
    if (mode === "rush") return;
    if (pool.length === 0) {
      setActivePuzzleId(null);
      return;
    }
    if (mode === "rated") {
      if (!activePuzzleId || !pool.some((p) => p.id === activePuzzleId)) {
        const picked = pickNextAdaptivePuzzle([], activeStudent.puzzleRating);
        if (picked) {
          setActivePuzzleId(picked.id);
          setRecentAdaptiveIds([picked.id]);
        }
      }
    } else if (mode === "theme") {
      const target = themeQueue[themeIndex % Math.max(1, themeQueue.length)];
      if (target && target.id !== activePuzzleId) {
        setActivePuzzleId(target.id);
      } else if (!target) {
        setActivePuzzleId(null);
      }
    }
    // Intentionally omit activeStudent.puzzleRating so rating change mid-puzzle never jumps!
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    mode,
    selectedTheme,
    difficultyFilter,
    statusFilter,
    themeIndex,
    pool.length,
    themeQueue.length,
  ]);

  const currentPuzzle: TacticalPuzzle | null = useMemo(() => {
    if (pool.length === 0) return null;
    if (mode === "rush") {
      const id = rushOrder[rushCursor];
      return pool.find((p) => p.id === id) ?? pool[0] ?? null;
    }
    if (activePuzzleId) {
      const found = pool.find((p) => p.id === activePuzzleId);
      if (found) return found;
    }
    if (mode === "theme") {
      return themeQueue[0] ?? null;
    }
    return pool[0] ?? null;
  }, [pool, mode, rushOrder, rushCursor, activePuzzleId, themeQueue]);

  const [fen, setFen] = useState(currentPuzzle?.fen ?? "8/8/8/8/8/8/8/8 w - - 0 1");
  const [moveCursor, setMoveCursor] = useState(0);
  const [status, setStatus] = useState<"playing" | "solved" | "failed">("playing");
  const [wrongAttempts, setWrongAttempts] = useState(0);
  const [hintsUsedTotal, setHintsUsedTotal] = useState(0);
  const [hintStage, setHintStage] = useState<0 | 1 | 2>(0);
  const [earnedStars, setEarnedStars] = useState<number>(0);
  const [mood, setMood] = useState<PipoMood>("thinking");
  const [feedback, setFeedback] = useState(
    "Temukan langkah taktik terbaik!"
  );
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(
    null
  );
  const [ratingDeltaToast, setRatingDeltaToast] = useState<number | null>(null);
  const [waitingOpp, setWaitingOpp] = useState(false);
  const [wrongMoveState, setWrongMoveState] = useState<{
    prevFen: string;
    prevLastMove: { from: string; to: string } | null;
    playedSan: string;
    from: string;
    to: string;
  } | null>(null);

  const resetBoardForPuzzle = useCallback(
    (puzzle: TacticalPuzzle | null, currentMode: "rated" | "theme" | "rush") => {
      clearOppTimer();
      cancelAltCheck();
      setWaitingOpp(false);
      setWrongMoveState(null);
      if (!puzzle) return;
      setFen(puzzle.fen);
      setMoveCursor(0);
      setStatus("playing");
      setWrongAttempts(0);
      setHintsUsedTotal(0);
      setHintStage(0);
      setEarnedStars(0);
      setMood("thinking");
      setLastMove(null);
      setRatingDeltaToast(null);
      const turnLabel = puzzle.orientation === "white" ? "Putih" : "Hitam";
      if (currentMode === "theme") {
        setFeedback(
          `Giliran ${turnLabel}! Cari pola ${PUZZLE_THEME_LABELS[puzzle.theme].id} (${PUZZLE_THEME_LABELS[puzzle.theme].en}).`
        );
      } else {
        setFeedback(
          `Giliran ${turnLabel}! Analisis Skak, Makan Buah, dan Ancaman untuk menemukan taktik terbaik.`
        );
      }
    },
    [cancelAltCheck, clearOppTimer]
  );

  useEffect(() => {
    resetBoardForPuzzle(currentPuzzle, mode);
  }, [currentPuzzle?.id, mode, resetBoardForPuzzle, currentPuzzle]);

  const finishRush = useCallback(
    (finalScore: number, reason: "time" | "lives" | "cleared" | "manual") => {
      stopRushTimer();
      clearOppTimer();
      setRushRunning(false);
      setRushDone(true);
      setStatus("failed");
      setMood(finalScore >= 5 ? "celebrate" : "happy");
      const xp = Math.min(60, Math.max(5, finalScore * 6));
      recordPuzzleRushScore(finalScore, xp);
      playChessSound(finalScore >= 5 ? "victory" : "correct", soundMuted);
      setFeedback(
        reason === "time"
          ? `Waktu Puzzle Rush habis! Skor akhirmu: ${finalScore} puzzle (+${xp} XP).`
          : reason === "cleared"
          ? `Luar biasa! Kamu menyapu bersih seluruh ${finalScore} puzzle di bank soal (+${xp} XP)!`
          : reason === "manual"
          ? `Puzzle Rush diakhiri. Skor akhirmu: ${finalScore} puzzle (+${xp} XP).`
          : `3 nyawa habis! Skor akhir Puzzle Rush: ${finalScore} puzzle (+${xp} XP).`
      );
    },
    [clearOppTimer, recordPuzzleRushScore, soundMuted, stopRushTimer]
  );

  function startPuzzleRush() {
    if (pool.length === 0) return;
    stopRushTimer();
    clearOppTimer();
    // Sort easiest → hardest with slight shuffle inside similar rating bands
    const sorted = [...pool]
      .map((p) => ({ p, key: p.rating + (Math.random() * 120 - 60) }))
      .sort((a, b) => a.key - b.key)
      .map((x) => x.p.id);
    setMode("rush");
    setRushOrder(sorted);
    setRushCursor(0);
    setRushScore(0);
    rushScoreRef.current = 0;
    setRushLives(RUSH_MAX_LIVES);
    setRushTimeLeft(RUSH_DURATION_SEC);
    setRushDone(false);
    setRushRunning(true);
    rushOverRef.current = false;

    const first = pool.find((p) => p.id === sorted[0]) ?? pool[0];
    resetBoardForPuzzle(first, "rush");
  }

  useEffect(() => {
    if (!rushRunning) return;
    const clock = createPausableClock(() => {
      setRushTimeLeft((prev) => (prev <= 1 ? 0 : prev - 1));
    });
    rushClockRef.current = clock;
    clock.start();
    const onVis = () => clock.syncVisibility();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clock.stop();
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [rushRunning]);

  useEffect(() => {
    if (!rushRunning || rushTimeLeft > 0 || rushOverRef.current) return;
    rushOverRef.current = true;
    finishRush(rushScoreRef.current, "time");
  }, [finishRush, rushRunning, rushTimeLeft]);

  const expectedMove = currentPuzzle?.moves[moveCursor] ?? "";

  // Hide theme badge in Mode Adaptif / Rush while playing & no hint used yet (avoid spoilers!)
  const showThemeBadge =
    mode === "theme" || status !== "playing" || hintStage >= 1;

  const boardArrows: BoardArrow[] = useMemo(() => {
    if (hintStage >= 2 && expectedMove && status === "playing" && mode !== "rush") {
      return [
        {
          from: expectedMove.slice(0, 2),
          to: expectedMove.slice(2, 4),
          color: "green",
        },
      ];
    }
    return [];
  }, [hintStage, expectedMove, status, mode]);

  const boardHighlights: BoardHighlight[] = useMemo(() => {
    if (wrongMoveState && status === "playing" && mode !== "rush") {
      return [
        { square: wrongMoveState.from, color: "yellow" },
        { square: wrongMoveState.to, color: "red" },
      ];
    }
    if (hintStage >= 1 && expectedMove && status === "playing" && mode !== "rush") {
      return [{ square: expectedMove.slice(0, 2), color: "yellow" }];
    }
    return [];
  }, [wrongMoveState, hintStage, expectedMove, status, mode]);

  function computeStars(
    wrongs: number,
    hints: number,
    assistedMove: boolean
  ): number {
    if (assistedMove || wrongs + hints >= 2) return 1;
    if (wrongs + hints === 1) return 2;
    return 3;
  }

  function advanceNextPuzzle() {
    clearOppTimer();
    if (mode === "rated") {
      const nextRecent = currentPuzzle
        ? [...recentAdaptiveIds.slice(-11), currentPuzzle.id]
        : recentAdaptiveIds;
      const next = pickNextAdaptivePuzzle(nextRecent, activeStudent.puzzleRating);
      if (next) {
        setRecentAdaptiveIds(nextRecent);
        setActivePuzzleId(next.id);
      }
    } else if (mode === "theme") {
      setThemeIndex((i) => i + 1);
    }
  }

  function executeCorrectPlayerMove(
    from: string,
    to: string,
    promotion: PieceSymbol | undefined,
    wasHint3Assist: boolean,
    isImmediateAltComplete = false,
    altEquivMessage?: string
  ) {
    if (!currentPuzzle || !expectedMove) return false;
    const chess = new Chess(fen);
    const applied = chess.move({
      from,
      to,
      promotion: promotion ?? (expectedMove[4] as PieceSymbol | undefined),
    });
    if (!applied) return false;

    const nextFen = chess.fen();
    setFen(nextFen);
    setLastMove({ from, to });
    setHintStage(0);

    const nextIdx = moveCursor + 1;
    const deliveredCheckmate = chess.isCheckmate();

    if (
      deliveredCheckmate ||
      isImmediateAltComplete ||
      nextIdx >= currentPuzzle.moves.length
    ) {
      playChessSound("correct", soundMuted);

      if (mode === "rush" && rushRunning) {
        const nextScore = rushScoreRef.current + 1;
        rushScoreRef.current = nextScore;
        setRushScore(nextScore);
        setStatus("solved");
        setMood("celebrate");
        setFeedback(`Benar! Skor Rush: ${nextScore}. Meluncur ke soal berikutnya...`);
        const nextCursor = rushCursor + 1;
        if (nextCursor >= rushOrder.length) {
          finishRush(nextScore, "cleared");
        } else {
          setWaitingOpp(true);
          oppTimerRef.current = setTimeout(() => {
            setWaitingOpp(false);
            setRushCursor(nextCursor);
          }, 360);
        }
        return true;
      }

      const totalHints = hintsUsedTotal + (wasHint3Assist ? 1 : 0);
      const stars = computeStars(wrongAttempts, totalHints, wasHint3Assist);
      const clean = stars === 3;
      setStatus("solved");
      setEarnedStars(stars);
      setMood("celebrate");
      setFeedback(
        altEquivMessage
          ? `${altEquivMessage} (${currentPuzzle.explanation})`
          : `Hebat! Kamu menemukan ${PUZZLE_THEME_LABELS[currentPuzzle.theme].id} (${PUZZLE_THEME_LABELS[currentPuzzle.theme].en})! ${currentPuzzle.explanation}`
      );
      setRatingDeltaToast(clean ? 14 : stars === 2 ? 6 : 0);
      recordPuzzleAttempt(currentPuzzle, clean, stars);
      return true;
    }

    playChessSound(applied.captured ? "capture" : "move", soundMuted);
    const oppUci = currentPuzzle.moves[nextIdx];
    const targetPuzzleId = currentPuzzle.id;
    setWaitingOpp(true);
    clearOppTimer();
    oppTimerRef.current = setTimeout(() => {
      setWaitingOpp(false);
      if (activePuzzleId && mode !== "rush" && activePuzzleId !== targetPuzzleId) {
        return;
      }
      try {
        const oppChess = new Chess(nextFen);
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
          setFeedback(
            "Langkah pertama tepat! Lanjutkan untuk menuntaskan taktiknya!"
          );
          playChessSound(opp.captured ? "capture" : "move", soundMuted);
        }
      } catch {
        // ignore stale timer
      }
    }, 320);

    return true;
  }

  function handleUndoWrongMove() {
    altCheck.cancel();
    if (!wrongMoveState) return;
    playChessSound("move", soundMuted);
    setFen(wrongMoveState.prevFen);
    setLastMove(wrongMoveState.prevLastMove);
    setWrongMoveState(null);
    setMood("thinking");
    setFeedback(
      "Langkah dibatalkan! Periksa kembali Skak, Makan Buah, dan Ancaman untuk menemukan jawaban terbaik."
    );
  }

  function handleMove(from: string, to: string, promotion?: PieceSymbol) {
    if (
      !currentPuzzle ||
      status !== "playing" ||
      waitingOpp ||
      wrongMoveState ||
      altCheck.checking ||
      !expectedMove
    ) {
      return false;
    }
    if (mode === "rush" && !rushRunning) return false;

    const uci = `${from}${to}${promotion ?? ""}`;
    let isCorrect =
      uci === expectedMove ||
      (expectedMove.length === 5 &&
        `${from}${to}q` === expectedMove &&
        !promotion);
    let isImmediateAltComplete = false;

    // 1. Accept curated alternative winning moves on move 1 (e.g. pzl-25 c3b5)
    if (
      !isCorrect &&
      moveCursor === 0 &&
      currentPuzzle.acceptedAltMoves &&
      currentPuzzle.acceptedAltMoves.length > 0
    ) {
      const matchedAlt = currentPuzzle.acceptedAltMoves.some(
        (alt) =>
          uci === alt ||
          (alt.length === 5 && `${from}${to}q` === alt && !promotion)
      );
      if (matchedAlt) {
        isCorrect = true;
        isImmediateAltComplete = true;
      }
    }

    // 2. Accept ANY legal immediate checkmate at ANY ply (e.g. 2.Re8# alternative in pzl-11)
    if (!isCorrect) {
      try {
        const mateCheck = new Chess(fen);
        const moved = mateCheck.move({ from, to, promotion: promotion ?? "q" });
        if (moved && mateCheck.isCheckmate()) {
          isCorrect = true;
          isImmediateAltComplete = true;
        }
      } catch {
        return false;
      }
    }

    const rejectWrongMove = () => {
      playChessSound("wrong", soundMuted);

      if (mode === "rush" && rushRunning) {
        const remaining = rushLives - 1;
        setRushLives(remaining);
        setMood("alert");
        if (remaining <= 0) {
          finishRush(rushScoreRef.current, "lives");
        } else {
          setFeedback(
            `Salah! Sisa nyawa: ${remaining}. Lanjut ke soal berikutnya...`
          );
          const nextCursor = rushCursor + 1;
          if (nextCursor >= rushOrder.length) {
            finishRush(rushScoreRef.current, "cleared");
          } else {
            setWaitingOpp(true);
            oppTimerRef.current = setTimeout(() => {
              setWaitingOpp(false);
              setRushCursor(nextCursor);
            }, 480);
          }
        }
        return false;
      }

      let playedSan = `${from}-${to}`;
      try {
        const wrongChess = new Chess(fen);
        const appliedWrong = wrongChess.move({
          from,
          to,
          promotion: promotion ?? "q",
        });
        if (appliedWrong) {
          playedSan = appliedWrong.san;
          setWrongMoveState({
            prevFen: fen,
            prevLastMove: lastMove,
            playedSan: appliedWrong.san,
            from,
            to,
          });
          setFen(wrongChess.fen());
          setLastMove({ from, to });
        }
      } catch {
        return false;
      }

      setWrongAttempts((w) => w + 1);
      setMood("alert");
      setFeedback(
        `Peringatan: langkah ${playedSan} tidak sesuai dengan solusi terbaik! Perhatikan posisi bidakmu sekarang, lalu tekan tombol Undo untuk mencoba lagi.`
      );
      return true;
    };

    // 3. Runtime tactical equivalence check (accepts equally winning alternatives like 1...Bd6+! on pzl-92)
    if (!isCorrect) {
      const checkUci =
        expectedMove.length === 5 && !promotion ? `${from}${to}q` : uci;
      altCheck.evaluate(
        {
          fen,
          playedUci: checkUci,
          expectedUci: expectedMove,
          goalType: currentPuzzle.goalType ?? "win",
        },
        (altEval) => {
          if (altEval.verdict === "equal_win") {
            executeCorrectPlayerMove(
              from,
              to,
              promotion,
              false,
              true,
              altEval.message
            );
            return;
          }
          if (altEval.verdict === "good_try") {
            playChessSound("move", soundMuted);
            setMood("thinking");
            setFeedback(
              altEval.message ??
                "Langkah bagus, tapi ada langkah lain yang jauh lebih mematikan! Coba cari lagi tanpa penalti."
            );
            return;
          }
          rejectWrongMove();
        }
      );
      return false;
    }

    return executeCorrectPlayerMove(
      from,
      to,
      promotion,
      false,
      isImmediateAltComplete,
      undefined
    );
  }

  // 3-Stage Progressive Hint System (disabled during Puzzle Rush)
  function handleProgressiveHint() {
    if (!currentPuzzle || status !== "playing" || !expectedMove || mode === "rush") {
      return;
    }

    if (hintStage === 0) {
      setHintStage(1);
      setHintsUsedTotal((h) => h + 1);
      setMood("thinking");
      const text =
        currentPuzzle.hint?.trim() || buildAutoHint1(fen, expectedMove);
      setFeedback(
        `Hint 1 (${PUZZLE_THEME_LABELS[currentPuzzle.theme].id}): ${text}`
      );
      return;
    }

    if (hintStage === 1) {
      setHintStage(2);
      setHintsUsedTotal((h) => h + 1);
      setMood("thinking");
      setFeedback(
        `Hint 2 (Arah Tujuan): Ikuti panah hijau dari ${expectedMove.slice(
          0,
          2
        )} ke ${expectedMove.slice(2, 4)}!`
      );
      return;
    }

    setHintsUsedTotal((h) => h + 1);
    executeCorrectPlayerMove(
      expectedMove.slice(0, 2),
      expectedMove.slice(2, 4),
      expectedMove[4] as PieceSymbol | undefined,
      true
    );
  }

  function revealSolution() {
    if (!currentPuzzle || status !== "playing" || mode === "rush") return;
    clearOppTimer();
    setWrongMoveState(null);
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
    setEarnedStars(0);
    setMood("thinking");
    setFeedback(`Solusi: ${currentPuzzle.explanation}`);
    setRatingDeltaToast(-8);
    recordPuzzleAttempt(currentPuzzle, false, 0);
  }

  const allThemes = Object.keys(PUZZLE_THEME_LABELS) as PuzzleTheme[];
  const totalStarsEarned = Object.values(activeStudent.puzzleStars ?? {}).reduce(
    (a, b) => a + b,
    0
  );

  const hintButtonLabel =
    hintStage === 0
      ? "Hint 1: Sorot Bidak"
      : hintStage === 1
      ? "Hint 2: Panah Tujuan"
      : "Hint 3: Jalankan Langkah";

  const formatRushClock = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${String(s).padStart(2, "0")}`;
  };

  const queueCounterLabel =
    mode === "rush"
      ? `Soal #${rushCursor + 1}`
      : mode === "theme"
      ? `#${(themeIndex % Math.max(1, themeQueue.length)) + 1} / ${themeQueue.length}`
      : `${activeStudent.solvedPuzzleIds.length} / ${pool.length} selesai`;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 border-b border-[#e4dfd8] pb-5 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-[#161b26] sm:text-3xl">
            Latihan Taktik
          </h1>
          <p className="mt-1 text-sm text-[#525b6c]">
            Bank soal terverifikasi FIDE &amp; Stockfish dari kurikulum SSCI, Lichess CC0, dan Chess.com.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1.5 rounded-md border border-[#f3cfd3] bg-[#fdf2f3] px-3 py-2 text-xs font-semibold text-[#a4343f] tabular-nums">
            <Flame className="h-3.5 w-3.5 fill-[#c04954] text-[#c04954]" />
            Streak: <strong>{activeStudent.streak} hari</strong>
          </div>
          <div className="inline-flex items-center gap-1 rounded-md border border-[#e4dfd8] bg-white px-3 py-2 text-xs font-semibold text-[#525b6c] tabular-nums">
            <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
            <strong>{totalStarsEarned}</strong> Bintang
          </div>
          <div className="rounded-md border border-[#e4dfd8] bg-white px-3 py-2 text-xs font-semibold text-[#525b6c] tabular-nums">
            Rating:{" "}
            <span className="ml-0.5 font-mono text-sm font-bold text-[#a4343f]">
              {activeStudent.puzzleRating}
            </span>
          </div>
          <div className="flex rounded-md border border-[#cfc8be] bg-white p-0.5">
            <button
              type="button"
              onClick={() => {
                stopRushTimer();
                setRushRunning(false);
                setRushDone(false);
                setMode("rated");
                const picked = pickNextAdaptivePuzzle(
                  [],
                  activeStudent.puzzleRating
                );
                if (picked) {
                  setActivePuzzleId(picked.id);
                  setRecentAdaptiveIds([picked.id]);
                }
              }}
              className={`rounded px-3 py-1.5 text-xs font-semibold transition-colors ${
                mode === "rated"
                  ? "bg-[#c04954] text-white"
                  : "text-[#525b6c] hover:text-[#161b26]"
              }`}
            >
              Adaptif
            </button>
            <button
              type="button"
              onClick={() => {
                stopRushTimer();
                setRushRunning(false);
                setRushDone(false);
                setMode("theme");
                setThemeIndex(0);
              }}
              className={`rounded px-3 py-1.5 text-xs font-semibold transition-colors ${
                mode === "theme"
                  ? "bg-[#c04954] text-white"
                  : "text-[#525b6c] hover:text-[#161b26]"
              }`}
            >
              Pilih Tema
            </button>
            <button
              type="button"
              onClick={() => {
                stopRushTimer();
                setRushRunning(false);
                setRushDone(false);
                setMode("rush");
                setRushTimeLeft(RUSH_DURATION_SEC);
                setRushLives(RUSH_MAX_LIVES);
                setRushScore(0);
              }}
              className={`inline-flex items-center gap-1 rounded px-3 py-1.5 text-xs font-semibold transition-colors ${
                mode === "rush"
                  ? "bg-[#c04954] text-white"
                  : "text-[#525b6c] hover:text-[#161b26]"
              }`}
            >
              <Zap className="h-3.5 w-3.5" />
              Rush 3m
            </button>
          </div>
        </div>
      </div>

      {/* Mode 2: Theme, Difficulty & Status Filter Strip */}
      {mode === "theme" && (
        <div className="space-y-3 rounded-xl border border-[#e4dfd8] bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[#eee9e2] pb-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-xs font-semibold text-[#667085]">
                Level:
              </span>
              {(["all", "Pemula", "Dasar", "Menengah", "Mahir"] as const).map(
                (lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => {
                      setDifficultyFilter(lvl);
                      setThemeIndex(0);
                    }}
                    className={`rounded-md border px-2.5 py-1 text-xs font-semibold transition-colors ${
                      difficultyFilter === lvl
                        ? "border-[#161b26] bg-[#161b26] text-white"
                        : "border-[#cfc8be] bg-white text-[#525b6c] hover:bg-[#f1ede8]"
                    }`}
                  >
                    {lvl === "all" ? "Semua Level" : lvl}
                  </button>
                )
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-xs font-semibold text-[#667085]">
                Status:
              </span>
              {(
                [
                  { id: "all", label: "Semua" },
                  { id: "unsolved", label: "Belum Selesai" },
                  { id: "solved", label: "Sudah Selesai" },
                ] as const
              ).map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => {
                    setStatusFilter(st.id);
                    setThemeIndex(0);
                  }}
                  className={`rounded-md border px-2.5 py-1 text-xs font-semibold transition-colors ${
                    statusFilter === st.id
                      ? "border-[#c04954] bg-[#fdf2f3] text-[#a4343f]"
                      : "border-[#cfc8be] bg-white text-[#525b6c] hover:bg-[#f1ede8]"
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => {
                setSelectedTheme("all");
                setThemeIndex(0);
              }}
              className={`rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors ${
                selectedTheme === "all"
                  ? "border-[#c04954] bg-[#c04954] text-white"
                  : "border-[#cfc8be] bg-white text-[#525b6c] hover:bg-[#f1ede8] hover:text-[#161b26]"
              }`}
            >
              Semua Tema ({pool.length})
            </button>
            {allThemes.map((t) => {
              const count = themeCounts.get(t) ?? 0;
              if (count === 0) return null;
              return (
                <button
                  key={t}
                  type="button"
                  onClick={() => {
                    setSelectedTheme(t);
                    setThemeIndex(0);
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
        </div>
      )}

      {/* Mode 3: Puzzle Rush Status Banner */}
      {mode === "rush" && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#e4dfd8] bg-white px-5 py-3.5">
          <div className="flex flex-wrap items-center gap-4">
            <div className="inline-flex items-center gap-1.5 font-mono text-lg font-extrabold tabular-nums text-[#161b26]">
              <Timer
                className={`h-4 w-4 ${
                  rushRunning && rushTimeLeft <= 20
                    ? "text-[#c04954]"
                    : "text-[#525b6c]"
                }`}
              />
              <span
                className={
                  rushRunning && rushTimeLeft <= 20 ? "text-[#a4343f]" : ""
                }
              >
                {formatRushClock(rushTimeLeft)}
              </span>
            </div>
            <div
              className="inline-flex items-center gap-1"
              aria-label={`Sisa ${rushLives} dari ${RUSH_MAX_LIVES} nyawa`}
            >
              {[1, 2, 3].map((n) => (
                <Heart
                  key={n}
                  className={`h-4 w-4 ${
                    n <= rushLives
                      ? "fill-[#c04954] text-[#c04954]"
                      : "text-[#d4cfc7]"
                  }`}
                />
              ))}
            </div>
            <div className="text-xs font-semibold text-[#525b6c] tabular-nums">
              Skor:{" "}
              <strong className="font-mono text-base text-[#161b26]">
                {rushScore}
              </strong>
            </div>
            <div className="inline-flex items-center gap-1 rounded-md bg-[#faf8f5] px-2.5 py-1 text-xs font-semibold text-[#525b6c] tabular-nums">
              <Trophy className="h-3.5 w-3.5 text-amber-600" />
              Rekor: {activeStudent.puzzleRushBest ?? 0}
            </div>
          </div>

          {!rushRunning ? (
            <button
              type="button"
              onClick={startPuzzleRush}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md bg-[#c04954] px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-[#a73a44]"
            >
              <Play className="h-3.5 w-3.5" />
              {rushDone ? "Main Rush Lagi" : "Mulai Puzzle Rush (3 Menit)"}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => finishRush(rushScoreRef.current, "manual")}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-[#cfc8be] bg-white px-3.5 py-2 text-xs font-semibold text-[#161b26] hover:bg-[#f1ede8]"
            >
              Akhiri &amp; Simpan Skor
            </button>
          )}
        </div>
      )}

      {/* Empty Queue Guard */}
      {!currentPuzzle ? (
        <div className="rounded-xl border border-[#e4dfd8] bg-white p-10 text-center">
          <Target className="mx-auto h-10 w-10 text-[#a4343f]" />
          <h2 className="mt-3 font-display text-lg font-bold text-[#161b26]">
            Belum ada puzzle aktif pada filter ini
          </h2>
          <p className="mt-1 text-sm text-[#525b6c]">
            Pilih tema lain atau hubungi Coach / Admin SSCI untuk menerbitkan soal baru di Puzzle Builder.
          </p>
          <button
            type="button"
            onClick={() => {
              setMode("theme");
              setSelectedTheme("all");
              setDifficultyFilter("all");
              setStatusFilter("all");
              setThemeIndex(0);
            }}
            className="mt-4 rounded-md bg-[#c04954] px-4 py-2 text-xs font-semibold text-white hover:bg-[#a73a44]"
          >
            Reset Semua Filter
          </button>
        </div>
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(300px,490px)_1fr]">
          <div className="flex flex-col items-center">
            <ChessBoard
              fen={fen}
              orientation={currentPuzzle.orientation}
              boardTheme={boardTheme}
              interactive={
                status === "playing" &&
                !waitingOpp &&
                !wrongMoveState &&
                !altCheck.checking &&
                (mode !== "rush" || rushRunning)
              }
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
                  {showThemeBadge ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-[#f3cfd3] bg-[#fdf2f3] px-2.5 py-0.5 text-xs font-semibold text-[#a4343f]">
                      <Target className="h-3.5 w-3.5" />
                      {PUZZLE_THEME_LABELS[currentPuzzle.theme].id}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full border border-[#e4dfd8] bg-[#faf8f5] px-2.5 py-0.5 text-xs font-semibold text-[#525b6c]">
                      <Target className="h-3.5 w-3.5" />
                      Tema Tersembunyi (Tanpa Spoiler)
                    </span>
                  )}
                  <span className="notation-chip">
                    ELO {currentPuzzle.rating}
                  </span>
                  <span className="text-xs text-[#667085]">
                    {currentPuzzle.source === "ssci_custom"
                      ? "Kurikulum SSCI"
                      : currentPuzzle.source === "chesscom"
                      ? "Chess.com"
                      : "Lichess CC0"}
                  </span>
                </div>
                <span className="font-mono text-xs text-[#667085] tabular-nums">
                  {queueCounterLabel}
                </span>
              </div>

              <div className="mt-4 flex items-start gap-3.5">
                <PipoMascot mood={mood} size={58} className="shrink-0" />
                <div className="flex-1">
                  <h2 className="font-display text-lg font-bold text-[#161b26]">
                    {showThemeBadge
                      ? currentPuzzle.title
                      : `Tantangan Taktik · Giliran ${
                          currentPuzzle.orientation === "white"
                            ? "Putih"
                            : "Hitam"
                        }`}
                  </h2>
                  <p role="status" className="mt-1 text-sm leading-relaxed text-[#525b6c]">
                    {mode === "rush" && !rushRunning && !rushDone
                      ? "Pecahkan sebanyak mungkin puzzle dari mudah ke sulit dalam 3 menit. Maksimal 3 kesalahan tanpa Hint!"
                      : altCheck.checking
                      ? ALTERNATIVE_MOVE_PENDING_TEXT
                      : feedback}
                  </p>

                  {wrongMoveState && status === "playing" && mode !== "rush" && (
                    <div
                      role="alert"
                      className="mt-3 flex flex-wrap items-center justify-between gap-2.5 rounded-lg border border-[#fecdca] bg-[#fef3f2] px-3.5 py-2.5 text-xs font-semibold text-[#b42318]"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <AlertTriangle className="h-4 w-4 shrink-0" />
                        Langkah{" "}
                        <strong className="font-mono">
                          {wrongMoveState.playedSan}
                        </strong>{" "}
                        belum tepat! Tekan Undo untuk mengembalikan bidak.
                      </span>
                      <button
                        type="button"
                        onClick={handleUndoWrongMove}
                        className="inline-flex min-h-[34px] items-center gap-1.5 rounded-md bg-[#c04954] px-3 py-1.5 text-xs font-bold text-white transition-colors hover:bg-[#a73a44]"
                      >
                        <Undo2 className="h-3.5 w-3.5" />
                        Undo Langkah
                      </button>
                    </div>
                  )}

                  {/* Star Rating + Feedback Toast after Puzzle Completion */}
                  {status === "solved" && mode !== "rush" && (
                    <div className="mt-3 flex flex-wrap items-center gap-3">
                      <div
                        className="flex items-center gap-0.5"
                        title={`Perolehan ${earnedStars} dari 3 bintang`}
                      >
                        {[1, 2, 3].map((n) => (
                          <Star
                            key={n}
                            className={`h-5 w-5 ${
                              n <= earnedStars
                                ? "fill-amber-400 text-amber-500"
                                : "fill-transparent text-[#d4cfc7]"
                            }`}
                          />
                        ))}
                      </div>
                      <span className="inline-flex items-center gap-1.5 rounded-md border border-[#bfe6d2] bg-[#edf8f2] px-3 py-1 text-xs font-semibold text-[#176644] tabular-nums">
                        <CheckCircle2 className="h-4 w-4" />
                        {earnedStars === 3
                          ? "Sempurna! +14 Rating · +15 XP"
                          : earnedStars === 2
                          ? "Bagus! +6 Rating · +8 XP"
                          : "Selesai dengan bantuan · +8 XP"}
                      </span>
                    </div>
                  )}

                  {status === "failed" &&
                    mode !== "rush" &&
                    ratingDeltaToast !== null && (
                      <div className="mt-3 inline-flex items-center gap-1.5 rounded-md border border-[#f3cfd3] bg-[#fdf2f3] px-3 py-1 text-xs font-semibold text-[#a4343f] tabular-nums">
                        Rating {ratingDeltaToast} · +2 XP latihan
                      </div>
                    )}
                </div>
              </div>

              {mode !== "rush" && (
                <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-[#e4dfd8] pt-4">
                  {status === "playing" ? (
                    <>
                      {wrongMoveState && (
                        <button
                          type="button"
                          onClick={handleUndoWrongMove}
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md bg-[#c04954] px-3.5 py-2 text-xs font-bold text-white transition-colors hover:bg-[#a73a44]"
                        >
                          <Undo2 className="h-4 w-4" />
                          Undo
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={handleProgressiveHint}
                        disabled={waitingOpp || Boolean(wrongMoveState)}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-[#f3cfd3] bg-[#fdf2f3] px-3.5 py-2 text-xs font-semibold text-[#a4343f] transition-colors hover:bg-[#f9e1e4] disabled:opacity-50"
                      >
                        <Lightbulb className="h-4 w-4" />
                        {hintButtonLabel}
                      </button>
                      <button
                        type="button"
                        onClick={revealSolution}
                        disabled={waitingOpp}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-[#cfc8be] bg-white px-3.5 py-2 text-xs font-semibold text-[#525b6c] transition-colors hover:bg-[#f1ede8] disabled:opacity-50"
                      >
                        <Eye className="h-4 w-4" />
                        Lihat Solusi
                      </button>
                      <span className="ml-auto text-xs font-medium text-[#667085] tabular-nums">
                        Salah: {wrongAttempts} · Hint: {hintsUsedTotal}
                      </span>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          resetBoardForPuzzle(currentPuzzle, mode);
                          setFeedback("Coba pecahkan lagi tanpa bantuan!");
                        }}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-[#cfc8be] bg-white px-3.5 py-2 text-xs font-semibold text-[#161b26] transition-colors hover:bg-[#f1ede8]"
                      >
                        <RotateCcw className="h-4 w-4" />
                        Ulangi Puzzle
                      </button>
                      <button
                        type="button"
                        onClick={advanceNextPuzzle}
                        className="ml-auto inline-flex min-h-[40px] items-center gap-1.5 rounded-md bg-[#c04954] px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#a73a44]"
                      >
                        Puzzle Berikutnya
                        <ArrowRight className="h-4 w-4" />
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>

            {/* Progress Bar per Kategori Taktik */}
            <div className="rounded-xl border border-[#e4dfd8] bg-white p-5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#161b26]">
                  Progress per Kategori Taktik
                </h3>
                <span className="font-mono text-xs text-[#667085] tabular-nums">
                  {activeStudent.solvedPuzzleIds.length} / {pool.length} selesai
                </span>
              </div>

              <div className="mt-3.5 grid gap-3 sm:grid-cols-2">
                {allThemes.map((th) => {
                  const inTheme = pool.filter((p) => p.theme === th);
                  if (inTheme.length === 0) return null;
                  const solvedInTheme = inTheme.filter((p) =>
                    activeStudent.solvedPuzzleIds.includes(p.id)
                  ).length;
                  const pct = Math.round((solvedInTheme / inTheme.length) * 100);
                  return (
                    <button
                      key={th}
                      type="button"
                      onClick={() => {
                        stopRushTimer();
                        setRushRunning(false);
                        setRushDone(false);
                        setMode("theme");
                        setSelectedTheme(th);
                        setThemeIndex(0);
                      }}
                      className="rounded-lg border border-[#e4dfd8] bg-[#faf8f5] p-3 text-left transition-colors hover:border-[#c04954]"
                    >
                      <div className="flex items-center justify-between text-xs font-semibold text-[#161b26]">
                        <span>{PUZZLE_THEME_LABELS[th].id}</span>
                        <span className="font-mono text-xs text-[#a4343f] tabular-nums">
                          {solvedInTheme}/{inTheme.length} Selesai
                        </span>
                      </div>
                      <div className="mt-2 h-2 overflow-hidden rounded-full bg-[#e9e4dc]">
                        <div
                          className="h-full rounded-full bg-[#c04954] transition-[width] duration-300"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
