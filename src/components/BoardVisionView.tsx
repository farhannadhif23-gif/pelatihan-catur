"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Chess, type PieceSymbol } from "chess.js";
import {
  Compass,
  Eye,
  EyeOff,
  FileText,
  Play,
  RotateCcw,
  ShieldAlert,
  Trophy,
  Volume2,
} from "lucide-react";
import { ChessBoard } from "@/components/ChessBoard";
import { Button } from "@/components/ui/Button";
import {
  formatSquareForSpeechId,
  playChessSfx,
  speakIndonesian,
  stopSpeaking,
} from "@/lib/audio-manager";
import { createPausableClock, createTimeoutTracker } from "@/lib/main-thread";
import { useSsci } from "@/lib/store";
import type {
  BoardHighlight,
  VisionMode,
  VisionSessionRecord,
} from "@/types/ssci";

const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"];
const RANKS = ["1", "2", "3", "4", "5", "6", "7", "8"];

function randomSquare(exclude?: string): string {
  for (let i = 0; i < 12; i++) {
    const f = FILES[Math.floor(Math.random() * 8)];
    const r = RANKS[Math.floor(Math.random() * 8)];
    const sq = `${f}${r}`;
    if (sq !== exclude) return sq;
  }
  return "e4";
}

// Curated 100% FIDE-legal SAN Drill bank covering pieces, captures, checks, castling, disambiguation & promotion
interface SanDrillItem {
  fen: string;
  targetSan: string;
  orientation: "white" | "black";
  hintId: string;
}

const FIDE_SAN_DRILLS: SanDrillItem[] = [
  {
    fen: "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1",
    targetSan: "e5",
    orientation: "black",
    hintId: "Pion Hitam maju ke kotak e5.",
  },
  {
    fen: "rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2",
    targetSan: "Nf3",
    orientation: "white",
    hintId: "N = Kuda (Knight). Lompatkan Kuda ke f3.",
  },
  {
    fen: "r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3",
    targetSan: "Bc4",
    orientation: "white",
    hintId: "B = Gajah (Bishop). Geser Gajah terang ke c4.",
  },
  {
    fen: "r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4",
    targetSan: "O-O",
    orientation: "white",
    hintId: "O-O = Rokade Pendek (geser Raja e1 dua langkah ke g1).",
  },
  {
    fen: "rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2",
    targetSan: "exd5",
    orientation: "white",
    hintId: "Pion di lajur-e memakan (x) pion di kotak d5.",
  },
  {
    fen: "r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3",
    targetSan: "Bb5",
    orientation: "white",
    hintId: "B = Gajah (Pembukaan Spanyol / Ruy Lopez ke b5).",
  },
  {
    fen: "r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5Q2/PPPP1PPP/RNB1K1NR w KQkq - 4 4",
    targetSan: "Qxf7#",
    orientation: "white",
    hintId: "Q = Menteri memakan f7 sekaligus Skakmat (#).",
  },
  {
    fen: "r2q1rk1/ppp2ppp/2np1n2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQ1RK1 w - - 0 7",
    targetSan: "Re1",
    orientation: "white",
    hintId: "R = Benteng (Rook). Geser Benteng f1 ke e1.",
  },
  {
    fen: "4r1k1/ppp2ppp/8/8/8/8/PPP2PPP/R4RK1 w - - 0 1",
    targetSan: "Rae1",
    orientation: "white",
    hintId: "Ada 2 Benteng bisa ke e1 — 'Rae1' berarti Benteng dari lajur-a ke e1!",
  },
  {
    fen: "r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/3P1N2/PPP2PPP/RNBQ1RK1 b kq - 0 5",
    targetSan: "O-O",
    orientation: "black",
    hintId: "Hitam Rokade Pendek (geser Raja e8 ke g8).",
  },
  {
    fen: "6k1/3P4/8/8/8/8/6PP/6K1 w - - 0 1",
    targetSan: "d8=Q+",
    orientation: "white",
    hintId: "Dorong Pion d7 ke d8 dan promosikan jadi Menteri (=Q) sambil Skak (+).",
  },
  {
    fen: "r1bqkbnr/pp1ppppp/2n5/2p5/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3",
    targetSan: "d4",
    orientation: "white",
    hintId: "Dorong pion d2 dua kotak ke d4 (Sisilia Terbuka).",
  },
  {
    fen: "r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4",
    targetSan: "Ng5",
    orientation: "white",
    hintId: "Lompatkan Kuda f3 ke g5 menyerang titik lemah f7.",
  },
  {
    fen: "rnbqkb1r/ppp2ppp/4pn2/3p4/2PP4/2N5/PP2PPPP/R1BQKBNR w KQkq - 2 4",
    targetSan: "Bg5",
    orientation: "white",
    hintId: "Gajah gelap c1 maju ke g5 memaku Kuda f6.",
  },
];

// Curated 100% FIDE-legal Piece Vision challenges (Hanging Piece & Safe Square)
interface PieceVisionChallenge {
  kind: "hanging" | "safe_square";
  fen: string;
  orientation: "white" | "black";
  prompt: string;
  /** For 'hanging': exact square(s) of hanging enemy piece. For 'safe_square': origin piece square */
  focusSquare?: string;
  validSquares: string[];
}

const PIECE_VISION_POOL: PieceVisionChallenge[] = [
  {
    kind: "hanging",
    fen: "r1bqkbnr/pppp1ppp/8/4n3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 0 4",
    orientation: "white",
    prompt: "Klik buah Hitam yang TIDAK TERJAGA (Buah Gantung)!",
    validSquares: ["e5"],
  },
  {
    kind: "hanging",
    fen: "r1bqk2r/pppp1ppp/2n2n2/1b2p3/4P3/2N2N2/PPPP1PPP/R1BQKB1R w KQkq - 0 5",
    orientation: "white",
    prompt: "Klik buah Hitam yang berdiri sendirian tanpa penjaga!",
    validSquares: ["b5"],
  },
  {
    kind: "hanging",
    fen: "4k3/ppp2ppp/8/3r4/2B5/8/PPP2PPP/4K3 w - - 0 1",
    orientation: "white",
    prompt: "Klik buah Hitam yang bisa langsung disambar gratis!",
    validSquares: ["d5"],
  },
  {
    kind: "hanging",
    fen: "4k3/pp3ppp/8/2n5/8/4B3/PP3PPP/6K1 w - - 0 1",
    orientation: "white",
    prompt: "Ada Kuda Hitam tanpa penjaga yang bisa langsung dimakan Gajah! Klik buah gantung itu!",
    validSquares: ["c5"],
  },
  {
    kind: "safe_square",
    fen: "4k3/ppp2ppp/2r5/8/3N4/8/PPP2PPP/4K3 w - - 0 1",
    orientation: "white",
    focusSquare: "d4",
    prompt: "Kuda Putih di d4 mau pindah! Klik SATU kotak tujuan legal yang AMAN dari serangan Benteng c6 & pion Hitam!",
    validSquares: ["b3", "b5", "e2", "f3", "f5"],
  },
  {
    kind: "safe_square",
    fen: "6k1/pp3ppp/8/3b4/8/4Q3/PP3PPP/6K1 w - - 0 1",
    orientation: "white",
    focusSquare: "e3",
    prompt: "Menteri e3 mau pindah! Klik SATU kotak tujuan legal yang AMAN dari Gajah d5 & pion Hitam!",
    validSquares: ["a3", "a7", "c1", "c3", "c5", "d2", "d3", "d4", "e1", "e2", "e5", "e7", "e8", "f4", "g3", "g5", "h3"],
  },
  {
    kind: "hanging",
    fen: "4k3/ppp2ppp/8/5q2/4B3/8/PPP2PPP/6K1 w - - 0 1",
    orientation: "white",
    prompt: "Klik buah Hitam mahal yang lupa dijaga (gantung) dan bisa disambar Gajah e4!",
    validSquares: ["f5"],
  },
  {
    kind: "safe_square",
    fen: "4k3/ppp2ppp/8/4r3/8/2B5/PPP2PPP/6K1 w - - 0 1",
    orientation: "white",
    focusSquare: "c3",
    prompt: "Gajah c3 mau bergerak! Klik satu kotak tujuan legal yang AMAN dari Benteng e5!",
    validSquares: ["d2", "d4", "b4"],
  },
];

function isDynamicSafeSquare(fen: string, focusSquare: string, targetSq: string): boolean {
  try {
    const chess = new Chess(fen);
    const mover = chess.turn();
    const opp = mover === "w" ? "b" : "w";
    const legal = chess.moves({ verbose: true }).filter((m) => m.from === focusSquare);
    const chosen = legal.find((m) => m.to === targetSq);
    if (!chosen) return false;
    chess.move(chosen);
    return !chess.isAttacked(targetSq as Parameters<Chess["isAttacked"]>[0], opp);
  } catch {
    return false;
  }
}

export function BoardVisionView() {
  const {
    activeStudent,
    students,
    soundMuted,
    ttsEnabled,
    boardTheme,
    recordVisionSession,
  } = useSsci();

  const [mode, setMode] = useState<VisionMode>("coord_sprint");
  const [durationSec, setDurationSec] = useState<30 | 60>(30);
  const [orientationPref, setOrientationPref] = useState<"white" | "black" | "random">(
    "white"
  );
  const [hideLabels, setHideLabels] = useState(false);
  const [ttsCoordEnabled, setTtsCoordEnabled] = useState(true);
  const [sanBeginnerHelp, setSanBeginnerHelp] = useState(true);

  const [running, setRunning] = useState(false);
  const [timeLeft, setTimeLeft] = useState<number>(30);
  const [score, setScore] = useState(0);
  const [attempts, setAttempts] = useState(0);
  const [sessionDone, setSessionDone] = useState(false);
  const [lastXpEarned, setLastXpEarned] = useState(0);

  // Mode 1: Coordinate Sprint
  const [targetSq, setTargetSq] = useState<string>("e4");
  const [currentOrientation, setCurrentOrientation] = useState<"white" | "black">(
    "white"
  );
  const [flashHighlights, setFlashHighlights] = useState<BoardHighlight[]>([]);

  // Mode 2: FIDE SAN Drill (10 questions per run)
  const [sanOrder, setSanOrder] = useState<SanDrillItem[]>(FIDE_SAN_DRILLS.slice(0, 10));
  const [sanIndex, setSanIndex] = useState(0);
  const [sanStatusText, setSanStatusText] = useState<string | null>(null);

  // Mode 3: Piece Vision (60s)
  const [pieceIdx, setPieceIdx] = useState(0);
  const [pieceFeedback, setPieceFeedback] = useState<string | null>(null);

  // Server history & leaderboard
  const [allSessions, setAllSessions] = useState<VisionSessionRecord[]>([]);

  const timerRef = useRef<ReturnType<typeof createPausableClock> | null>(null);
  const timeoutsRef = useRef(createTimeoutTracker());
  const sessionOverRef = useRef(false);
  const scoreRef = useRef(0);
  const attemptsRef = useRef(0);
  const resultCardRef = useRef<HTMLElement | null>(null);
  const finishSessionRef = useRef<(finalScore: number, finalAttempts: number, activeMode: VisionMode) => void>(
    () => {}
  );

  // Lock background page scrolling on mobile/Android while fullscreen board focus is active
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (running && window.innerWidth < 1024) {
      const prevOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      return () => {
        document.body.style.overflow = prevOverflow;
      };
    }
  }, [running]);

  const fetchSessions = useCallback(async () => {
    try {
      const res = await fetch("/api/vision/sessions?scope=all", { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as { sessions: VisionSessionRecord[] };
        setAllSessions(data.sessions ?? []);
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    fetchSessions();
  }, [fetchSessions]);

  const finishSession = useCallback(
    async (finalScore: number, finalAttempts: number, activeMode: VisionMode) => {
      if (sessionOverRef.current) return;
      sessionOverRef.current = true;
      if (timerRef.current) {
        timerRef.current.stop();
        timerRef.current = null;
      }
      stopSpeaking();
      setRunning(false);
      setSessionDone(true);

      const acc =
        finalAttempts > 0 ? Math.round((finalScore / finalAttempts) * 100) : 0;
      playChessSfx("success", soundMuted);

      const xpEarned = Math.min(40, Math.max(10, finalScore * 2));
      setLastXpEarned(xpEarned);
      recordVisionSession(activeMode, finalScore, xpEarned);

      if (typeof window !== "undefined") {
        timeoutsRef.current.set(() => {
          const reduceMotion =
            typeof window !== "undefined" &&
            window.matchMedia("(prefers-reduced-motion: reduce)").matches;
          resultCardRef.current?.scrollIntoView({
            behavior: reduceMotion ? "auto" : "smooth",
            block: "start",
          });
        }, 80);
      }

      try {
        await fetch("/api/vision/sessions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            studentId: activeStudent.id,
            mode: activeMode,
            durationSec: activeMode === "piece_vision" ? 60 : durationSec,
            orientation: orientationPref,
            hideLabels,
            score: finalScore,
            attempts: finalAttempts,
            accuracyPct: acc,
          }),
        });
        fetchSessions();
      } catch {
        // ignore
      }
    },
    [
      activeStudent.id,
      durationSec,
      fetchSessions,
      hideLabels,
      orientationPref,
      recordVisionSession,
      soundMuted,
    ]
  );

  // Cleanup timer on unmount
  useEffect(() => {
    finishSessionRef.current = finishSession;
  }, [finishSession]);

  useEffect(() => {
    const timeouts = timeoutsRef.current;
    return () => {
      timerRef.current?.stop();
      timeouts.clearAll();
      stopSpeaking();
    };
  }, []);

  useEffect(() => {
    if (!running) return;
    const onVis = () => timerRef.current?.syncVisibility();
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [running]);

  useEffect(() => {
    if (!running || timeLeft > 0 || sessionOverRef.current) return;
    finishSessionRef.current(scoreRef.current, attemptsRef.current, mode);
  }, [mode, running, timeLeft]);

  useEffect(() => {
    if (!running || timeLeft > 5 || timeLeft < 1) return;
    playChessSfx("tick", soundMuted);
  }, [running, soundMuted, timeLeft]);

  function startSession() {
    timerRef.current?.stop();
    timeoutsRef.current.clearAll();
    sessionOverRef.current = false;
    const dur = mode === "piece_vision" ? 60 : mode === "fide_san" ? 90 : durationSec;
    setTimeLeft(dur);
    setScore(0);
    setAttempts(0);
    scoreRef.current = 0;
    attemptsRef.current = 0;
    setSessionDone(false);
    setFlashHighlights([]);
    setSanStatusText(null);
    setPieceFeedback(null);
    setRunning(true);

    if (mode === "coord_sprint") {
      const startOrient =
        orientationPref === "random"
          ? Math.random() < 0.5
            ? "white"
            : "black"
          : orientationPref;
      setCurrentOrientation(startOrient);
      const sq = randomSquare();
      setTargetSq(sq);
      if (ttsCoordEnabled && ttsEnabled) {
        speakIndonesian(formatSquareForSpeechId(sq), { muted: soundMuted, rate: 1.15 });
      }
    } else if (mode === "fide_san") {
      const shuffled = [...FIDE_SAN_DRILLS]
        .sort(() => Math.random() - 0.5)
        .slice(0, 10);
      setSanOrder(shuffled);
      setSanIndex(0);
    } else {
      setPieceIdx(Math.floor(Math.random() * PIECE_VISION_POOL.length));
    }

    const clock = createPausableClock(() => {
      setTimeLeft((prev) => (prev <= 1 ? 0 : prev - 1));
    });
    timerRef.current = clock;
    clock.start();
  }

  // Mode 1 square click
  function handleCoordClick(sq: string) {
    if (!running || mode !== "coord_sprint") return;
    const nextAttempts = attemptsRef.current + 1;
    attemptsRef.current = nextAttempts;
    setAttempts(nextAttempts);

    if (sq === targetSq) {
      const nextScore = scoreRef.current + 1;
      scoreRef.current = nextScore;
      setScore(nextScore);
      playChessSfx("move", soundMuted);
      setFlashHighlights([{ square: sq, color: "green" }]);

      // Flip board every 5 questions if orientationPref === 'random'
      if (orientationPref === "random" && nextScore % 5 === 0) {
        setCurrentOrientation((o) => (o === "white" ? "black" : "white"));
      }

      const nextSq = randomSquare(targetSq);
      setTargetSq(nextSq);
      if (ttsCoordEnabled && ttsEnabled) {
        speakIndonesian(formatSquareForSpeechId(nextSq), {
          muted: soundMuted,
          rate: 1.15,
        });
      }
      timeoutsRef.current.set(() => setFlashHighlights([]), 240);
    } else {
      playChessSfx("error", soundMuted);
      setFlashHighlights([
        { square: sq, color: "red" },
        { square: targetSq, color: "green" },
      ]);
      timeoutsRef.current.set(() => setFlashHighlights([]), 500);
    }
  }

  // Mode 2 FIDE SAN move handler
  function handleSanMove(from: string, to: string, promotion?: PieceSymbol): boolean {
    if (!running || mode !== "fide_san") return false;
    const item = sanOrder[sanIndex];
    if (!item) return false;

    const chess = new Chess(item.fen);
    let moved;
    try {
      moved = chess.move({ from, to, promotion: promotion ?? "q" });
    } catch {
      return false;
    }
    if (!moved) return false;

    const nextAttempts = attemptsRef.current + 1;
    attemptsRef.current = nextAttempts;
    setAttempts(nextAttempts);

    // Compare normalized SAN (ignoring trailing +/# differences if equivalent)
    const cleanTarget = item.targetSan.replace(/[+#]$/, "");
    const cleanPlayed = moved.san.replace(/[+#]$/, "");

    if (moved.san === item.targetSan || cleanPlayed === cleanTarget) {
      const nextScore = scoreRef.current + 1;
      scoreRef.current = nextScore;
      setScore(nextScore);
      playChessSfx("success", soundMuted);
      setSanStatusText(`Benar! ${moved.san} tepat sekali.`);

      if (sanIndex + 1 >= sanOrder.length) {
        finishSession(nextScore, nextAttempts, "fide_san");
      } else {
        timeoutsRef.current.set(() => {
          setSanIndex((i) => i + 1);
          setSanStatusText(null);
        }, 420);
      }
      return true;
    }

    playChessSfx("error", soundMuted);
    setSanStatusText(
      `Langkahmu terbaca "${moved.san}", sedangkan targetnya "${item.targetSan}". Coba lagi!`
    );
    return false;
  }

  // Mode 3 Piece Vision square click
  const currentPieceChallenge = PIECE_VISION_POOL[pieceIdx % PIECE_VISION_POOL.length];

  function handlePieceVisionClick(sq: string) {
    if (!running || mode !== "piece_vision") return;
    const nextAttempts = attemptsRef.current + 1;
    attemptsRef.current = nextAttempts;
    setAttempts(nextAttempts);

    const isValid =
      currentPieceChallenge.validSquares.includes(sq) ||
      (currentPieceChallenge.kind === "safe_square" &&
        Boolean(currentPieceChallenge.focusSquare) &&
        isDynamicSafeSquare(
          currentPieceChallenge.fen,
          currentPieceChallenge.focusSquare!,
          sq
        ));

    if (isValid) {
      const nextScore = scoreRef.current + 1;
      scoreRef.current = nextScore;
      setScore(nextScore);
      playChessSfx("success", soundMuted);
      setFlashHighlights([{ square: sq, color: "green" }]);
      setPieceFeedback(`Tepat! Kotak ${sq} adalah jawaban yang benar!`);
      timeoutsRef.current.set(() => {
        setFlashHighlights([]);
        setPieceFeedback(null);
        setPieceIdx((i) => (i + 1) % PIECE_VISION_POOL.length);
      }, 450);
    } else {
      playChessSfx("error", soundMuted);
      setFlashHighlights([
        { square: sq, color: "red" },
        { square: currentPieceChallenge.validSquares[0], color: "green" },
      ]);
      setPieceFeedback(
        `Belum aman/tepat! Contoh jawaban yang benar: ${currentPieceChallenge.validSquares[0]}.`
      );
      timeoutsRef.current.set(() => {
        setFlashHighlights([]);
      }, 650);
    }
  }

  const personalBest = useMemo(() => {
    const mine = allSessions.filter(
      (s) => s.studentId === activeStudent.id && s.mode === mode
    );
    return mine.length > 0 ? Math.max(...mine.map((m) => m.score)) : 0;
  }, [allSessions, activeStudent.id, mode]);

  const classLeaderboard = useMemo(() => {
    const classIds = new Set(
      students.filter((s) => s.classId === activeStudent.classId).map((s) => s.id)
    );
    const bestByStudent = new Map<string, { name: string; score: number; acc: number }>();
    for (const sess of allSessions) {
      if (sess.mode !== mode || !classIds.has(sess.studentId)) continue;
      const stu = students.find((s) => s.id === sess.studentId);
      if (!stu) continue;
      const prev = bestByStudent.get(sess.studentId);
      if (!prev || sess.score > prev.score) {
        bestByStudent.set(sess.studentId, {
          name: stu.name,
          score: sess.score,
          acc: sess.accuracyPct,
        });
      }
    }
    return Array.from(bestByStudent.values()).sort((a, b) => b.score - a.score);
  }, [allSessions, activeStudent.classId, mode, students]);

  const activeSanItem = sanOrder[sanIndex] ?? FIDE_SAN_DRILLS[0];

  const boardFen =
    mode === "coord_sprint"
      ? "8/8/8/8/8/8/8/8 w - - 0 1"
      : mode === "fide_san"
      ? activeSanItem.fen
      : currentPieceChallenge.fen;

  const boardOrient: "white" | "black" =
    mode === "coord_sprint"
      ? currentOrientation
      : mode === "fide_san"
      ? activeSanItem.orientation
      : currentPieceChallenge.orientation;

  const combinedHighlights: BoardHighlight[] = useMemo(() => {
    const list = [...flashHighlights];
    if (
      mode === "piece_vision" &&
      currentPieceChallenge.focusSquare
    ) {
      list.push({ square: currentPieceChallenge.focusSquare, color: "yellow" });
    }
    return list;
  }, [flashHighlights, mode, currentPieceChallenge]);

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-ssci-border pb-4">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-ssci-ink">
            Visi Papan &amp; Notasi FIDE
          </h1>
          <p className="mt-1 text-sm text-ssci-muted">
            Latih refleks koordinat, baca notasi resmi turnamen FIDE, dan deteksi buah
            gantung dalam 3 mode interaktif.
          </p>
        </div>

        {/* 3 Mode Switcher */}
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: "coord_sprint", label: "1. Sprint Koordinat", icon: Compass },
              { id: "fide_san", label: "2. Baca Notasi FIDE", icon: FileText },
              { id: "piece_vision", label: "3. Visi Buah", icon: ShieldAlert },
            ] as const
          ).map((m) => {
            const Icon = m.icon;
            return (
              <button
                key={m.id}
                type="button"
                aria-pressed={mode === m.id}
                disabled={running}
                onClick={() => {
                  setMode(m.id);
                  setSessionDone(false);
                  setFlashHighlights([]);
                }}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-2 text-xs font-bold transition-colors disabled:opacity-50 ${
                  mode === m.id
                    ? "bg-ssci-rose text-white"
                    : "border border-ssci-border-strong bg-white text-ssci-muted hover:bg-ssci-subtle-bg"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {m.label}
              </button>
            );
          })}
        </div>
      </header>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,510px)_1fr]">
        {/* Left: Interactive Vision Board — Auto Fullscreen Focus on Mobile/Android while running */}
        <div
          className={
            running
              ? "fixed inset-0 z-50 flex flex-col justify-between bg-ssci-ink px-3 py-3 text-white lg:static lg:z-auto lg:block lg:rounded-xl lg:border lg:border-ssci-border lg:bg-white lg:p-4 lg:text-ssci-ink"
              : "rounded-xl border border-ssci-border bg-white p-4"
          }
        >
          {/* Compact Mobile Fullscreen HUD Bar */}
          {running && (
            <div className="mb-2 flex items-center justify-between gap-2 lg:hidden">
              <div className="flex items-center gap-2 text-xs font-bold tabular-nums">
                <span
                  className={`rounded-md px-2.5 py-1 font-mono text-sm font-extrabold ${
                    timeLeft <= 5
                      ? "bg-ssci-rose text-white"
                      : "bg-white/15 text-[var(--illust-fbbf24)]"
                  }`}
                >
                  {timeLeft}d
                </span>
                <span className="rounded-md bg-white/10 px-2.5 py-1 font-mono text-sm">
                  Skor: {score}
                </span>
              </div>
              <button
                type="button"
                onClick={() => finishSession(scoreRef.current, attemptsRef.current, mode)}
                className="rounded-md border border-white/25 bg-white/10 px-3 py-1.5 text-xs font-bold text-white hover:bg-white/20"
              >
                Selesai &amp; Hasil
              </button>
            </div>
          )}

          {/* Prompt Banner */}
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-ssci-ink px-4 py-2.5 text-white lg:mb-3 lg:bg-ssci-ink lg:py-3">
            {mode === "coord_sprint" && (
              <>
                <div>
                  <p className="text-xs font-semibold text-[var(--illust-cbd5e1)]">
                    Klik kotak ini!
                  </p>
                  <p className="font-mono text-3xl font-black text-[var(--illust-fbbf24)]">
                    {running ? targetSq : "SIAP?"}
                  </p>
                </div>
                {running && ttsCoordEnabled && ttsEnabled && (
                  <button
                    type="button"
                    onClick={() =>
                      speakIndonesian(formatSquareForSpeechId(targetSq), {
                        muted: soundMuted,
                        rate: 1.1,
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-md bg-white/15 px-2.5 py-1.5 text-xs font-semibold hover:bg-white/25"
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                    Ulangi Suara
                  </button>
                )}
              </>
            )}

            {mode === "fide_san" && (
              <div className="w-full">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-[var(--illust-cbd5e1)]">
                    Gerakkan bidak sesuai notasi FIDE ({sanIndex + 1}/{sanOrder.length})
                  </p>
                  <span className="rounded bg-white/15 px-2 py-0.5 text-xs font-bold">
                    Giliran {activeSanItem.orientation === "white" ? "Putih" : "Hitam"}
                  </span>
                </div>
                <p className="mt-1 font-mono text-3xl font-black text-[var(--illust-fbbf24)]">
                  {running ? activeSanItem.targetSan : "SIAP?"}
                </p>
                {running && sanBeginnerHelp && (
                  <p className="mt-1 text-xs text-[var(--illust-e2e8f0)]">{activeSanItem.hintId}</p>
                )}
              </div>
            )}

            {mode === "piece_vision" && (
              <div className="w-full">
                <p className="text-xs font-semibold text-[var(--illust-fbbf24)]">
                  {currentPieceChallenge.kind === "hanging"
                    ? "Tantangan Buah Gantung"
                    : "Tantangan Petak Aman"}
                </p>
                <p className="mt-1 text-sm font-bold text-white">
                  {running
                    ? currentPieceChallenge.prompt
                    : "Klik tombol Mulai untuk latihan deteksi buah gantung & petak aman 60 detik!"}
                </p>
              </div>
            )}
          </div>

          <div className={running ? "flex flex-1 items-center justify-center lg:block" : ""}>
            <ChessBoard
              fen={boardFen}
              orientation={boardOrient}
              boardTheme={boardTheme}
              interactive={running && mode === "fide_san"}
              allowedColor={boardOrient === "white" ? "w" : "b"}
              hideCoordinates={mode === "coord_sprint" && hideLabels}
              highlights={combinedHighlights}
              sizeClass={
                running
                  ? "w-full max-w-[min(94vw,calc(100dvh-190px))] lg:max-w-[490px]"
                  : "w-full max-w-[490px]"
              }
              onSquareClick={
                mode === "coord_sprint"
                  ? handleCoordClick
                  : mode === "piece_vision"
                  ? handlePieceVisionClick
                  : undefined
              }
              onMove={mode === "fide_san" ? handleSanMove : undefined}
            />
          </div>

          {sanStatusText && mode === "fide_san" && (
            <p
              aria-live="polite"
              className={`mt-2 rounded-lg p-2.5 text-xs font-semibold ${
                running
                  ? "bg-white/15 text-white lg:bg-ssci-canvas lg:text-ssci-ink"
                  : "bg-ssci-canvas text-ssci-ink"
              }`}
            >
              {sanStatusText}
            </p>
          )}
          {pieceFeedback && mode === "piece_vision" && (
            <p
              aria-live="polite"
              className={`mt-2 rounded-lg p-2.5 text-xs font-semibold ${
                running
                  ? "bg-white/15 text-white lg:bg-ssci-canvas lg:text-ssci-ink"
                  : "bg-ssci-canvas text-ssci-ink"
              }`}
            >
              {pieceFeedback}
            </p>
          )}
        </div>

        {/* Right: Controls, Live Score, Settings & Class High Scores */}
        <div className="space-y-4">
          {/* Live Scoreboard & Post-Session Result Card */}
          <section
            ref={resultCardRef}
            className="rounded-xl border border-ssci-border bg-white p-5"
          >
            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="rounded-lg bg-ssci-canvas p-3">
                <p className="text-xs font-semibold text-ssci-subtle">Waktu</p>
                <p
                  className={`mt-0.5 font-mono text-2xl font-extrabold tabular-nums ${
                    running && timeLeft <= 5 ? "text-rose-600" : "text-ssci-ink"
                  }`}
                >
                  {timeLeft}d
                </p>
              </div>
              <div className="rounded-lg bg-ssci-rose-soft p-3">
                <p className="text-xs font-semibold text-ssci-rose-ink">Skor</p>
                <p className="mt-0.5 font-mono text-2xl font-extrabold text-ssci-rose tabular-nums">
                  {score}
                </p>
              </div>
              <div className="rounded-lg bg-emerald-50 p-3">
                <p className="text-xs font-semibold text-emerald-800">Akurasi</p>
                <p className="mt-0.5 font-mono text-2xl font-extrabold text-emerald-900 tabular-nums">
                  {attempts > 0 ? Math.round((score / attempts) * 100) : 100}%
                </p>
              </div>
            </div>

            {sessionDone && (
              <div className="mt-4 space-y-2 rounded-xl border border-ssci-success-border bg-ssci-success-soft p-4 text-xs text-ssci-ink">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-display text-sm font-extrabold text-ssci-success">
                    Tantangan Selesai — Hasil Akhir
                  </p>
                  <span className="rounded-full bg-ssci-success px-2.5 py-0.5 font-mono text-xs font-bold text-white tabular-nums">
                    +{lastXpEarned} XP
                  </span>
                </div>
                <p className="text-ssci-ink tabular-nums">
                  Skor Akhir: <strong>{score}</strong> ({attempts > 0 ? Math.round((score / attempts) * 100) : 0}% akurasi dari {attempts} percobaan) · Rekor Pribadi:{" "}
                  <strong>{Math.max(personalBest, score)}</strong>. Rekor tersimpan ke server!
                </p>
              </div>
            )}

            <div className="mt-4 flex flex-wrap gap-2">
              {!running ? (
                <Button className="flex-1" onClick={startSession}>
                  <Play className="h-4 w-4" />
                  {sessionDone ? "Main Lagi" : "Mulai Tantangan"}
                </Button>
              ) : (
                <button
                  type="button"
                  onClick={() => finishSession(scoreRef.current, attemptsRef.current, mode)}
                  className="inline-flex flex-1 min-h-11 items-center justify-center gap-2 rounded-lg bg-ssci-ink px-4 py-2 text-sm font-bold text-white hover:bg-ssci-ink-hover"
                >
                  <RotateCcw className="h-4 w-4" />
                  Selesaikan &amp; Simpan Skor
                </button>
              )}
            </div>
          </section>

          {/* Mode Settings */}
          <section className="rounded-xl border border-ssci-border bg-white p-5 space-y-3">
            <h3 className="font-display text-sm font-bold text-ssci-ink">
              Pengaturan Latihan
            </h3>

            {mode === "coord_sprint" && (
              <div className="space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-ssci-muted">Durasi Sprint</span>
                  <div className="flex gap-1.5">
                    {([30, 60] as const).map((d) => (
                      <button
                        key={d}
                        type="button"
                        disabled={running}
                        onClick={() => {
                          setDurationSec(d);
                          setTimeLeft(d);
                        }}
                        className={`rounded-md px-3 py-1 font-bold ${
                          durationSec === d
                            ? "bg-ssci-ink text-white"
                            : "border border-ssci-border-strong bg-white text-ssci-muted"
                        }`}
                      >
                        {d} detik
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-ssci-muted">Sudut Pandang</span>
                  <div className="flex gap-1.5">
                    {(
                      [
                        { id: "white", label: "Putih" },
                        { id: "black", label: "Hitam" },
                        { id: "random", label: "Acak (Flip)" },
                      ] as const
                    ).map((o) => (
                      <button
                        key={o.id}
                        type="button"
                        disabled={running}
                        onClick={() => {
                          setOrientationPref(o.id);
                          if (o.id !== "random") setCurrentOrientation(o.id);
                        }}
                        className={`rounded-md px-2.5 py-1 font-bold ${
                          orientationPref === o.id
                            ? "bg-ssci-ink text-white"
                            : "border border-ssci-border-strong bg-white text-ssci-muted"
                        }`}
                      >
                        {o.label}
                      </button>
                    ))}
                  </div>
                </div>

                <label
                  htmlFor="vision-hide-labels"
                  className="flex cursor-pointer items-center justify-between rounded-lg bg-ssci-canvas px-3 py-2"
                >
                  <span className="inline-flex items-center gap-1.5 font-semibold text-ssci-ink">
                    {hideLabels ? (
                      <EyeOff className="h-3.5 w-3.5 text-ssci-rose" />
                    ) : (
                      <Eye className="h-3.5 w-3.5 text-ssci-muted" />
                    )}
                    Mode Pro (Sembunyikan huruf/angka pinggir)
                  </span>
                  <input
                    id="vision-hide-labels"
                    type="checkbox"
                    checked={hideLabels}
                    onChange={(e) => setHideLabels(e.target.checked)}
                    className="h-4 w-4 accent-ssci-rose"
                  />
                </label>

                <label
                  htmlFor="vision-tts-coord"
                  className="flex cursor-pointer items-center justify-between rounded-lg bg-ssci-canvas px-3 py-2"
                >
                  <span className="inline-flex items-center gap-1.5 font-semibold text-ssci-ink">
                    <Volume2 className="h-3.5 w-3.5 text-ssci-rose" />
                    Bacakan Koordinat dengan Suara (TTS id-ID)
                  </span>
                  <input
                    id="vision-tts-coord"
                    type="checkbox"
                    checked={ttsCoordEnabled && ttsEnabled}
                    disabled={!ttsEnabled}
                    onChange={(e) => setTtsCoordEnabled(e.target.checked)}
                    className="h-4 w-4 accent-ssci-rose"
                  />
                </label>
              </div>
            )}

            {mode === "fide_san" && (
              <div className="space-y-2.5 text-xs">
                <label
                  htmlFor="vision-san-help"
                  className="flex cursor-pointer items-center justify-between rounded-lg bg-ssci-canvas px-3 py-2"
                >
                  <span className="font-semibold text-ssci-ink">
                    Mode Pemula (Tampilkan petunjuk simbol FIDE)
                  </span>
                  <input
                    id="vision-san-help"
                    type="checkbox"
                    checked={sanBeginnerHelp}
                    onChange={(e) => setSanBeginnerHelp(e.target.checked)}
                    className="h-4 w-4 accent-ssci-rose"
                  />
                </label>
                <div className="rounded-lg border border-ssci-border bg-ssci-canvas p-3 text-xs leading-relaxed text-ssci-muted">
                  <strong>Kamus Cepat FIDE:</strong> <code>K</code>=Raja,{" "}
                  <code>Q</code>=Menteri, <code>R</code>=Benteng, <code>B</code>=Gajah,{" "}
                  <code>N</code>=Kuda, <code>x</code>=Makan, <code>+</code>=Skak,{" "}
                  <code>#</code>=Skakmat, <code>O-O</code>=Rokade Pendek.
                </div>
              </div>
            )}

            {mode === "piece_vision" && (
              <p className="text-xs leading-relaxed text-ssci-muted">
                Durasi 60 detik. Fokus melatih mata melihat <strong>Buah Gantung</strong>{" "}
                (milik lawan yang lupa dijaga) dan memilih <strong>Petak Aman</strong>{" "}
                agar tidak blunder 1 langkah di turnamen!
              </p>
            )}
          </section>

          {/* High Score & Class Leaderboard */}
          <section className="rounded-xl border border-ssci-border bg-white p-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <Trophy className="h-4 w-4 text-amber-500" />
                <h3 className="font-display text-sm font-bold text-ssci-ink">
                  Rekor Pribadi &amp; Kelas
                </h3>
              </div>
              <span className="rounded-md bg-ssci-rose-soft px-2.5 py-0.5 text-xs font-extrabold text-ssci-rose tabular-nums">
                Rekormu: {personalBest}
              </span>
            </div>

            {classLeaderboard.length === 0 ? (
              <p className="mt-2.5 text-xs text-ssci-subtle">
                Belum ada rekor kelas di mode ini. Jadilah yang pertama mencetak skor!
              </p>
            ) : (
              <div className="mt-3 space-y-1.5">
                {classLeaderboard.slice(0, 5).map((row, idx) => (
                  <div
                    key={row.name}
                    className="flex items-center justify-between rounded-lg bg-ssci-canvas px-3 py-2 text-xs"
                  >
                    <span className="font-semibold text-ssci-ink">
                      #{idx + 1} {row.name}
                    </span>
                    <span className="font-mono font-bold text-ssci-rose tabular-nums">
                      {row.score} ({row.acc}%)
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
