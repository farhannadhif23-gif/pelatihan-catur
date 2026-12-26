"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Brain,
  Calendar,
  CalendarClock,
  CheckCircle2,
  Compass,
  Flame,
  ShieldCheck,
  Star,
  Target,
  Trophy,
  Zap,
} from "lucide-react";
import { PipoMascot } from "@/components/PipoMascot";
import { BADGES } from "@/data/curriculum";
import { getDailyPuzzleIndex, todayWibIso } from "@/lib/security";
import { useSsci } from "@/lib/store";
import {
  getSsciTitle,
  PUZZLE_THEME_LABELS,
  type Lesson,
  type PuzzleTheme,
  type StudentSppSummary,
} from "@/types/ssci";

interface StudentDashboardProps {
  srsDueCount?: number;
  onOpenLesson: (lessonId: string) => void;
  onOpenLessonTrack: (track: Lesson["track"]) => void;
  onOpenPuzzleTheme: (theme?: PuzzleTheme) => void;
  onOpenPuzzleById: (puzzleId: string) => void;
  onOpenDrill: (drillId?: string) => void;
  onOpenPlacement: () => void;
  onNavigate: (
    tab:
      | "lessons"
      | "puzzles"
      | "practice"
      | "review"
      | "srs"
      | "vision"
      | "profile"
  ) => void;
}

function renderBadgeIcon(icon: string, unlocked: boolean) {
  const cls = `h-4 w-4 ${unlocked ? "text-[#a4343f]" : "text-[#667085]"}`;
  switch (icon) {
    case "star":
      return <Star className={cls} />;
    case "flame":
      return <Flame className={cls} />;
    case "zap":
      return <Zap className={cls} />;
    case "trophy":
      return <Trophy className={cls} />;
    case "shield":
      return <ShieldCheck className={cls} />;
    case "target":
      return <Target className={cls} />;
    case "crown":
      return <Trophy className={cls} />;
    default:
      return <Star className={cls} />;
  }
}

export function StudentDashboard({
  srsDueCount = 0,
  onOpenLesson,
  onOpenLessonTrack,
  onOpenPuzzleTheme,
  onOpenPuzzleById,
  onOpenDrill,
  onOpenPlacement,
  onNavigate,
}: StudentDashboardProps) {
  const {
    activeStudent,
    activeClass,
    assignments,
    lessons,
    puzzles,
    drills,
    students,
  } = useSsci();

  const [sppSummary, setSppSummary] = useState<StudentSppSummary | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/spp?studentId=${encodeURIComponent(activeStudent.id)}`, {
      cache: "no-store",
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { summary?: StudentSppSummary } | null) => {
        if (!cancelled && d?.summary) setSppSummary(d.summary);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [activeStudent.id]);

  const titleInfo = getSsciTitle(activeStudent.xp);
  const xpPct = titleInfo.nextXp
    ? Math.min(
        100,
        Math.round(
          ((activeStudent.xp - titleInfo.minXp) /
            (titleInfo.nextXp - titleInfo.minXp)) *
            100
        )
      )
    : 100;

  const publishedPuzzles = useMemo(
    () =>
      puzzles.filter(
        (p) => p.status !== "draft" && p.status !== "needs_review"
      ),
    [puzzles]
  );

  const dailyPuzzle = useMemo(() => {
    if (publishedPuzzles.length === 0) return null;
    const idx = getDailyPuzzleIndex(publishedPuzzles.length, todayWibIso());
    return publishedPuzzles[idx] ?? publishedPuzzles[0];
  }, [publishedPuzzles]);

  const dailySolved = dailyPuzzle
    ? activeStudent.solvedPuzzleIds.includes(dailyPuzzle.id)
    : false;

  const weakestTheme = useMemo(() => {
    const themes = Object.keys(PUZZLE_THEME_LABELS) as PuzzleTheme[];
    const withAttempts = themes
      .map((t) => {
        const st = activeStudent.themeStats[t] ?? { attempts: 0, solved: 0 };
        const acc =
          st.attempts > 0 ? Math.round((st.solved / st.attempts) * 100) : null;
        return { theme: t, attempts: st.attempts, solved: st.solved, acc };
      })
      .filter((r) => r.attempts > 0)
      .sort((a, b) => (a.acc ?? 100) - (b.acc ?? 100));

    if (withAttempts.length > 0) return withAttempts[0];
    return { theme: "fork" as PuzzleTheme, attempts: 0, solved: 0, acc: null };
  }, [activeStudent.themeStats]);

  const totalStars = Object.values(activeStudent.puzzleStars ?? {}).reduce(
    (a, b) => a + b,
    0
  );

  const classAssignments = assignments.filter(
    (a) => a.classId === activeStudent.classId
  );

  const today = todayWibIso();
  const nextDay = new Date(today + "T00:00:00Z");
  nextDay.setUTCDate(nextDay.getUTCDate() + 1);
  const tomorrow = nextDay.toISOString().slice(0, 10);
  const urgentAssignment = classAssignments
    .filter((assignment) => !activeStudent.assignmentProgress[assignment.id]?.completed &&
      assignment.dueDate.slice(0, 10) >= today && assignment.dueDate.slice(0, 10) <= tomorrow)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate))[0];

  const classLeaderboard = [...students]
    .filter((s) => s.classId === activeStudent.classId)
    .sort((a, b) => b.weeklyXp - a.weeklyXp);

  const nextLesson =
    lessons.find((l) => !activeStudent.completedLessons[l.id]) ?? lessons[0];

  const completedLessonsCount = Object.keys(
    activeStudent.completedLessons
  ).length;

  const levelSummary = [
    {
      num: "00",
      name: "Pra-Pemula",
      subtitle: "Mengenal papan, gerak bidak, skak, dan aturan dasar FIDE.",
      track: "Pra-Pemula" as const,
    },
    {
      num: "01",
      name: "Basic",
      subtitle: "Pembukaan, taktik dasar, skakmat Menteri/Benteng, dan promosi pion.",
      track: "Pemula" as const,
    },
    {
      num: "02",
      name: "Intermediate",
      subtitle: "Kombinasi taktik lanjutan, oposisi Benteng, Outpost, Philidor & Lucena.",
      track: "Taktik Dasar" as const,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header hangat & ringkas dengan maskot Pipo */}
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[#e4dfd8] pb-5">
        <div className="flex items-center gap-3.5">
          <PipoMascot mood="happy" size={52} className="shrink-0" />
          <div>
            <h1 className="font-display text-2xl font-extrabold text-[#161b26] sm:text-3xl">
              Halo, {activeStudent.name.split(" ")[0]}
            </h1>
            <p className="mt-0.5 text-sm text-[#525b6c]">
              {activeClass.name} · {activeClass.schedule} · Pelatih:{" "}
              {activeClass.coachName}
              {sppSummary !== null && (
                <span
                  className={`ml-2 inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-bold tabular-nums ${
                    sppSummary.remainingSessions <= 0
                      ? "border-[#fecdca] bg-[#fef3f2] text-[#b42318]"
                      : sppSummary.remainingSessions === 1
                      ? "border-amber-300 bg-amber-50 text-amber-900"
                      : "border-[#bfe6d2] bg-[#edf8f2] text-[#176644]"
                  }`}
                >
                  Sisa SPP: {sppSummary.remainingSessions} sesi
                </span>
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {urgentAssignment ? (
            <a href="#pr-kelas" className="inline-flex min-h-11 items-center rounded-md bg-[#a73a44] px-4 py-2 text-sm font-semibold text-white hover:bg-[#8c2933]">
              Kerjakan PR: {urgentAssignment.title}
            </a>
          ) : nextLesson ? (
            <button
              type="button"
              onClick={() => onOpenLesson(nextLesson.id)}
              className="inline-flex min-h-[40px] items-center rounded-md bg-[#c04954] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#a73a44]"
            >
              {completedLessonsCount ? "Lanjutkan" : "Mulai"} Materi: {nextLesson.title}
            </button>
          ) : (
            <button type="button" onClick={() => onNavigate("puzzles")} className="inline-flex min-h-11 items-center rounded-md bg-[#a73a44] px-4 py-2 text-sm font-semibold text-white">Mulai Latihan Taktik</button>
          )}
          <button
            type="button"
            onClick={() => onNavigate("practice")}
            className="inline-flex min-h-[40px] items-center rounded-md border border-[#cfc8be] bg-white px-4 py-2 text-sm font-semibold text-[#161b26] transition-colors hover:bg-[#f1ede8]"
          >
            Sparring Bot
          </button>
        </div>
      </header>

      {/* Banner Kuis Kalibrasi Level (khusus siswa baru yang belum placementDone) */}
      {!activeStudent.placementDone && (
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#f3cfd3] bg-[#fdf2f3] px-4 py-3.5">
          <div>
            <p className="text-sm font-bold text-[#161b26]">
              Ukur level taktik awalmu dalam 1 menit!
            </p>
            <p className="text-xs text-[#525b6c]">
              Jawab 4 posisi singkat agar soal Mode Adaptif langsung pas dengan
              kemampuanmu.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenPlacement}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md bg-[#c04954] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#a73a44]"
          >
            Mulai Kalibrasi
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </section>
      )}

      {/* Strip progres terpadu — border 2x2 rapi di mobile */}
      <section
        aria-label="Ringkasan progres siswa"
        className="grid grid-cols-2 overflow-hidden rounded-xl border border-[#e4dfd8] bg-white sm:grid-cols-4"
      >
        <div className="border-b border-r border-[#e4dfd8] p-4 sm:border-b-0">
          <p className="text-xs text-[#667085]">Gelar &amp; XP</p>
          <p className="mt-1 text-base font-extrabold text-[#161b26]">
            {titleInfo.name}
          </p>
          <p className="mt-0.5 text-xs text-[#525b6c] tabular-nums">
            {activeStudent.xp}
            {titleInfo.nextXp ? ` / ${titleInfo.nextXp} XP` : " XP (Master)"}
          </p>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#f1ede8]">
            <div
              className="h-full rounded-full bg-[#c04954] transition-[width] duration-300"
              style={{ width: `${xpPct}%` }}
            />
          </div>
        </div>

        <div className="border-b border-[#e4dfd8] p-4 sm:border-b-0 sm:border-r">
          <p className="text-xs text-[#667085]">Streak harian</p>
          <p className="mt-1 text-xl font-extrabold text-[#161b26] tabular-nums">
            {activeStudent.streak} hari
          </p>
          <p className="mt-0.5 text-xs text-[#525b6c] tabular-nums">
            {activeStudent.streakFreezeLeft} freeze · rekor{" "}
            {activeStudent.longestStreak ?? activeStudent.streak} hr
          </p>
        </div>

        <div className="border-r border-[#e4dfd8] p-4">
          <p className="text-xs text-[#667085]">Rating &amp; Bintang</p>
          <p className="mt-1 text-xl font-extrabold text-[#161b26] tabular-nums">
            {activeStudent.puzzleRating}
          </p>
          <p className="mt-0.5 inline-flex items-center gap-1 text-xs text-[#525b6c] tabular-nums">
            <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
            {totalStars} bintang · {activeStudent.solvedPuzzleIds.length} soal
          </p>
        </div>

        <div className="p-4">
          <p className="text-xs text-[#667085]">Materi &amp; Rush</p>
          <p className="mt-1 text-xl font-extrabold text-[#161b26] tabular-nums">
            {completedLessonsCount} / {lessons.length}
          </p>
          <p className="mt-0.5 text-xs text-[#525b6c] tabular-nums">
            {activeStudent.completedDrillIds.length} drill · Rush{" "}
            {activeStudent.puzzleRushBest ?? 0}
          </p>
        </div>
      </section>

      {/* Daily Puzzle & Latih Tema Terlemah */}
      <section
        aria-label="Rekomendasi latihan hari ini"
        className="grid gap-3 md:grid-cols-2"
      >
        {dailyPuzzle && (
          <div className="flex min-w-0 flex-col items-start justify-between gap-3 rounded-xl border border-[#e4dfd8] bg-white p-4 sm:flex-row sm:items-center">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 text-xs font-bold text-[#a4343f]">
                  <Calendar className="h-3.5 w-3.5" />
                  Puzzle Harian SSCI
                </span>
                <span className="notation-chip">ELO {dailyPuzzle.rating}</span>
                {dailySolved && (
                  <span className="rounded-full border border-[#bfe6d2] bg-[#edf8f2] px-2 py-0.5 text-xs font-semibold text-[#176644]">
                    Tuntas
                  </span>
                )}
              </div>
              <p className="mt-1 break-words text-sm font-bold text-[#161b26]">
                {dailySolved
                  ? dailyPuzzle.title
                  : `Giliran ${
                      dailyPuzzle.orientation === "white" ? "Putih" : "Hitam"
                    } — temukan taktik hari ini!`}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onOpenPuzzleById(dailyPuzzle.id)}
              className="inline-flex min-h-[38px] shrink-0 items-center gap-1 rounded-md bg-[#c04954] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#a73a44]"
            >
              {dailySolved ? "Lihat" : "Pecahkan"}
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <div className="flex min-w-0 flex-col items-start justify-between gap-3 rounded-xl border border-[#e4dfd8] bg-white p-4 sm:flex-row sm:items-center">
          <div className="min-w-0">
            <span className="inline-flex items-center gap-1 text-xs font-bold text-[#525b6c]">
              {weakestTheme.acc !== null && weakestTheme.acc < 60 ? (
                <AlertTriangle className="h-3.5 w-3.5 text-[#a4343f]" />
              ) : (
                <Target className="h-3.5 w-3.5 text-[#a4343f]" />
              )}
              Latih Tema Terlemah
            </span>
            <p className="mt-1 break-words text-sm font-bold text-[#161b26]">
              {PUZZLE_THEME_LABELS[weakestTheme.theme].id} (
              {PUZZLE_THEME_LABELS[weakestTheme.theme].en})
              {weakestTheme.acc !== null && (
                <span className="ml-1.5 font-mono text-xs text-[#a4343f] tabular-nums">
                  {weakestTheme.acc}%
                </span>
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onOpenPuzzleTheme(weakestTheme.theme)}
            className="inline-flex min-h-[38px] shrink-0 items-center gap-1 rounded-md border border-[#cfc8be] bg-white px-3.5 py-2 text-xs font-semibold text-[#161b26] hover:bg-[#f1ede8]"
          >
            Latih Sekarang
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </section>

      {/* Pintasan Smart Learning Suite */}
      <section
        aria-label="Fitur Pembelajaran Pintar"
        className="grid gap-3 sm:grid-cols-3"
      >
        <button
          type="button"
          onClick={() => onNavigate("srs")}
          className="flex items-start gap-3 rounded-xl border border-[#e4dfd8] bg-white p-4 text-left transition-colors hover:border-[#c04954] hover:bg-[#fdf2f3]/40"
        >
          <div className="rounded-lg bg-[#fdf2f3] p-2 text-[#c04954]">
            <Brain className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-bold text-[#161b26]">
                Bank Latihan Ulang
              </p>
              {srsDueCount > 0 && (
                <span className="rounded-full bg-[#c04954] px-2 py-0.5 text-xs font-extrabold text-white tabular-nums">
                  {srsDueCount} siap
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs text-[#525b6c]">
              Ulang puzzle salah &amp; blunder partaimu (jadwal 1/3/7/14 hari).
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate("review")}
          className="flex items-start gap-3 rounded-xl border border-[#e4dfd8] bg-white p-4 text-left transition-colors hover:border-[#c04954] hover:bg-[#fdf2f3]/40"
        >
          <div className="rounded-lg bg-[#f1ede8] p-2 text-[#161b26]">
            <BarChart3 className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-[#161b26]">
              Analisis Partai (PGN)
            </p>
            <p className="mt-0.5 text-xs text-[#525b6c]">
              Review Blunder/Brilian Stockfish + mode Perbaiki Blunder interaktif.
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate("vision")}
          className="flex items-start gap-3 rounded-xl border border-[#e4dfd8] bg-white p-4 text-left transition-colors hover:border-[#c04954] hover:bg-[#fdf2f3]/40"
        >
          <div className="rounded-lg bg-emerald-50 p-2 text-emerald-700">
            <Compass className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-[#161b26]">
              Visi Papan &amp; FIDE
            </p>
            <p className="mt-0.5 text-xs text-[#525b6c]">
              Sprint Koordinat suara, baca notasi SAN FIDE &amp; buah gantung.
            </p>
          </div>
        </button>
      </section>

      <div id="pr-kelas" className="scroll-mt-24" />
      {/* Isi Utama: PR & Kurikulum di kiri, Peringkat & Lencana di kanan */}
      <div className="grid items-start gap-6 lg:grid-cols-[1.45fr_1fr]">
        <div className="space-y-6">
          {/* Tugas Mingguan */}
          <section className="rounded-xl border border-[#e4dfd8] bg-white p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-bold text-[#161b26]">
                  PR &amp; Tugas dari Pelatih
                </h2>
                <p className="mt-0.5 text-xs text-[#667085]">
                  Selesaikan setiap bagian untuk mendapatkan bonus XP dan
                  lencana Rajin PR.
                </p>
              </div>
              <span className="notation-chip">
                {classAssignments.length} tugas
              </span>
            </div>

            {classAssignments.length === 0 ? (
              <p className="mt-4 rounded-lg border border-dashed border-[#cfc8be] bg-[#f7f5f2] px-4 py-6 text-center text-sm text-[#525b6c]">
                Belum ada PR baru untuk kelasmu. Kamu bisa lanjut latihan
                mandiri di menu Materi atau Taktik.
              </p>
            ) : (
              <div className="mt-4 divide-y divide-[#e4dfd8]">
                {classAssignments.map((asg) => {
                  const prog = activeStudent.assignmentProgress[asg.id] ?? {
                    lessonDone: false,
                    puzzlesDone: 0,
                    drillDone: false,
                    completed: false,
                  };
                  const targetLesson = lessons.find(
                    (l) => l.id === asg.lessonId
                  );
                  const targetDrill = drills.find((d) => d.id === asg.drillId);

                  return (
                    <div key={asg.id} className="py-4 first:pt-1 last:pb-0">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-bold text-[#161b26]">
                            {asg.title}
                          </h3>
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                              prog.completed
                                ? "border-[#bfe6d2] bg-[#edf8f2] text-[#176644]"
                                : "border-[#f3cfd3] bg-[#fdf2f3] text-[#a4343f]"
                            }`}
                          >
                            {prog.completed ? "Tuntas" : "Aktif"}
                          </span>
                        </div>
                        <span className="notation-chip">+{asg.xpBonus} XP</span>
                      </div>

                      <p className="mt-1 flex items-center gap-1.5 text-xs text-[#667085] tabular-nums">
                        <CalendarClock className="h-3.5 w-3.5" />
                        Tenggat {asg.dueDate} · {asg.coachName}
                      </p>

                      <div className="mt-3 space-y-2">
                        {targetLesson && (
                          <div className="flex items-center justify-between gap-3 rounded-lg bg-[#f7f5f2] px-3.5 py-2">
                            <div className="flex items-center gap-2 text-xs font-medium text-[#161b26]">
                              <CheckCircle2
                                className={`h-4 w-4 shrink-0 ${
                                  prog.lessonDone
                                    ? "text-[#176644]"
                                    : "text-[#cfc8be]"
                                }`}
                              />
                              <span>Materi: {targetLesson.title}</span>
                            </div>
                            <button
                              type="button"
                              onClick={() => onOpenLesson(targetLesson.id)}
                              className="shrink-0 rounded-md bg-[#c04954] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#a73a44]"
                            >
                              {prog.lessonDone ? "Ulangi" : "Kerjakan"}
                            </button>
                          </div>
                        )}

                        {asg.puzzleTargetCount > 0 && (
                          <div className="flex items-center justify-between gap-3 rounded-lg bg-[#f7f5f2] px-3.5 py-2">
                            <div className="flex items-center gap-2 text-xs font-medium text-[#161b26] tabular-nums">
                              <CheckCircle2
                                className={`h-4 w-4 shrink-0 ${
                                  prog.puzzlesDone >= asg.puzzleTargetCount
                                    ? "text-[#176644]"
                                    : "text-[#cfc8be]"
                                }`}
                              />
                              <span>
                                Taktik{" "}
                                {asg.puzzleTheme
                                  ? PUZZLE_THEME_LABELS[asg.puzzleTheme].id
                                  : "Bebas"}
                                : {prog.puzzlesDone}/{asg.puzzleTargetCount}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                onOpenPuzzleTheme(asg.puzzleTheme)
                              }
                              className="shrink-0 rounded-md border border-[#cfc8be] bg-white px-3 py-1.5 text-xs font-semibold text-[#161b26] transition-colors hover:bg-[#f1ede8]"
                            >
                              Latihan
                            </button>
                          </div>
                        )}

                        {targetDrill && (
                          <div className="flex items-center justify-between gap-3 rounded-lg bg-[#f7f5f2] px-3.5 py-2">
                            <div className="flex items-center gap-2 text-xs font-medium text-[#161b26]">
                              <CheckCircle2
                                className={`h-4 w-4 shrink-0 ${
                                  prog.drillDone
                                    ? "text-[#176644]"
                                    : "text-[#cfc8be]"
                                }`}
                              />
                              <span>Drill: {targetDrill.title}</span>
                            </div>
                            <button
                              type="button"
                              onClick={() => onOpenDrill(targetDrill.id)}
                              className="shrink-0 rounded-md border border-[#cfc8be] bg-white px-3 py-1.5 text-xs font-semibold text-[#161b26] transition-colors hover:bg-[#f1ede8]"
                            >
                              Praktek
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Daftar Jalur Kurikulum */}
          <section className="rounded-xl border border-[#e4dfd8] bg-white p-5">
            <div className="flex items-baseline justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-bold text-[#161b26]">
                  Kurikulum 3 tahap SSCI
                </h2>
                <p className="mt-0.5 text-xs text-[#667085]">
                  Pilih tahap materi sesuai level latihanmu saat ini.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate("lessons")}
                className="text-xs font-semibold text-[#a4343f] hover:underline"
              >
                Semua materi →
              </button>
            </div>

            <div className="mt-3 divide-y divide-[#e4dfd8]">
              {levelSummary.map((lvl) => {
                const trackLessons = lessons.filter(
                  (l) => l.track === lvl.track
                );
                const doneCount = trackLessons.filter((l) =>
                  Boolean(activeStudent.completedLessons[l.id])
                ).length;

                return (
                  <button
                    key={lvl.num}
                    type="button"
                    onClick={() => onOpenLessonTrack(lvl.track)}
                    className="-mx-2 flex w-full items-center justify-between gap-4 rounded-md px-2 py-3 text-left transition-colors hover:bg-[#f7f5f2]"
                  >
                    <div>
                      <p className="text-sm font-bold text-[#161b26]">
                        {lvl.name}{" "}
                        <span className="ml-1 font-mono text-xs font-semibold text-[#a4343f] tabular-nums">
                          ({doneCount}/{trackLessons.length})
                        </span>
                      </p>
                      <p className="mt-0.5 text-xs text-[#525b6c]">
                        {lvl.subtitle}
                      </p>
                    </div>
                    <span className="notation-chip shrink-0">{lvl.num}</span>
                  </button>
                );
              })}
            </div>
          </section>
        </div>

        {/* Kolom Kanan: Tabel Peringkat Kelas + Lencana */}
        <div className="space-y-6">
          <section className="rounded-xl border border-[#e4dfd8] bg-white p-5">
            <h2 className="font-display text-base font-bold text-[#161b26]">
              Peringkat mingguan kelas
            </h2>
            <p className="mt-0.5 text-xs text-[#667085]">{activeClass.name}</p>

            <div className="mt-3 overflow-x-auto">
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr className="border-b border-[#cfc8be] text-left text-xs font-semibold text-[#667085]">
                    <th className="py-2 pr-2">#</th>
                    <th className="py-2 pr-2">Siswa</th>
                    <th className="py-2 text-right">XP Minggu Ini</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e4dfd8]">
                  {classLeaderboard.map((stu, idx) => {
                    const isMe = stu.id === activeStudent.id;
                    return (
                      <tr
                        key={stu.id}
                        className={isMe ? "bg-[#fdf2f3]" : undefined}
                      >
                        <td className="py-2.5 pr-2 font-mono text-xs text-[#525b6c] tabular-nums">
                          {idx + 1}
                        </td>
                        <td className="py-2.5 pr-2 font-semibold text-[#161b26]">
                          {stu.name}
                          {isMe && (
                            <span className="ml-1.5 rounded-full border border-[#f3cfd3] bg-white px-2 py-0.5 text-xs font-semibold text-[#a4343f]">
                              Kamu
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 text-right font-mono text-xs font-bold text-[#161b26] tabular-nums">
                          {stu.weeklyXp} XP
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <section className="rounded-xl border border-[#e4dfd8] bg-white p-5">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="font-display text-base font-bold text-[#161b26]">
                Lencana pencapaian
              </h2>
              <span className="font-mono text-xs text-[#667085] tabular-nums">
                {activeStudent.earnedBadgeIds.length}/{BADGES.length}
              </span>
            </div>

            <ul className="mt-3 divide-y divide-[#e4dfd8]">
              {BADGES.map((badge) => {
                const unlocked = activeStudent.earnedBadgeIds.includes(
                  badge.id
                );
                return (
                  <li
                    key={badge.id}
                    className={`flex items-start justify-between gap-3 py-3 first:pt-1 last:pb-0 ${
                      unlocked ? "" : "opacity-60"
                    }`}
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span
                          className={`inline-flex h-7 w-7 items-center justify-center rounded-md border ${
                            unlocked
                              ? "border-[#f3cfd3] bg-[#fdf2f3]"
                              : "border-[#e4dfd8] bg-[#f7f5f2]"
                          }`}
                        >
                          {renderBadgeIcon(badge.icon, unlocked)}
                        </span>
                        <span className="text-sm font-bold text-[#161b26]">
                          {badge.title}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-[#525b6c]">
                        {badge.description}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full border px-2 py-0.5 text-xs font-semibold ${
                        unlocked
                          ? "border-[#bfe6d2] bg-[#edf8f2] text-[#176644]"
                          : "border-[#e4dfd8] bg-[#f7f5f2] text-[#667085]"
                      }`}
                    >
                      {unlocked ? "Diraih" : "Terkunci"}
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
