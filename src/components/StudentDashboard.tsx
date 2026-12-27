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
import { Button } from "@/components/ui/Button";
import { BADGES } from "@/data/curriculum";
import { formatTanggalId } from "@/lib/format-tanggal";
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
  const cls = `h-4 w-4 ${unlocked ? "text-ssci-rose-ink" : "text-ssci-subtle"}`;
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
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-ssci-border pb-5">
        <div className="flex items-center gap-3.5">
          <PipoMascot mood="happy" size={52} className="shrink-0" />
          <div>
            <h1 className="font-display text-2xl font-extrabold text-ssci-ink sm:text-3xl">
              Halo, {activeStudent.name.split(" ")[0]}
            </h1>
            <p className="mt-0.5 text-sm text-ssci-muted">
              {activeClass.name} · {activeClass.schedule} · Pelatih:{" "}
              {activeClass.coachName}
              {sppSummary !== null && (
                <span
                  className={`ml-2 inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-bold tabular-nums ${
                    sppSummary.remainingSessions <= 0
                      ? "border-ssci-danger-border bg-ssci-danger-soft text-ssci-danger"
                      : sppSummary.remainingSessions === 1
                      ? "border-amber-300 bg-amber-50 text-amber-900"
                      : "border-ssci-success-border bg-ssci-success-soft text-ssci-success"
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
            <a href="#pr-kelas" className="inline-flex min-h-11 items-center rounded-md bg-ssci-rose-hover px-4 py-2 text-sm font-semibold text-white hover:bg-[var(--illust-8c2933)]">
              Kerjakan PR: {urgentAssignment.title}
            </a>
          ) : nextLesson ? (
            <Button onClick={() => onOpenLesson(nextLesson.id)}>
              {completedLessonsCount ? "Lanjutkan" : "Mulai"} Materi: {nextLesson.title}
            </Button>
          ) : (
            <button type="button" onClick={() => onNavigate("puzzles")} className="inline-flex min-h-11 items-center rounded-md bg-ssci-rose-hover px-4 py-2 text-sm font-semibold text-white">Mulai Latihan Taktik</button>
          )}
          <button
            type="button"
            onClick={() => onNavigate("practice")}
            className="inline-flex min-h-[40px] items-center rounded-md border border-ssci-border-strong bg-white px-4 py-2 text-sm font-semibold text-ssci-ink transition-colors hover:bg-ssci-subtle-bg"
          >
            Sparring Bot
          </button>
        </div>
      </header>

      {/* Banner Kuis Kalibrasi Level (khusus siswa baru yang belum placementDone) */}
      {!activeStudent.placementDone && (
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-ssci-rose-border bg-ssci-rose-soft px-4 py-3.5">
          <div>
            <p className="text-sm font-bold text-ssci-ink">
              Ukur level taktik awalmu dalam 1 menit!
            </p>
            <p className="text-xs text-ssci-muted">
              Jawab 4 posisi singkat agar soal Mode Adaptif langsung pas dengan
              kemampuanmu.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenPlacement}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md bg-ssci-rose px-3.5 py-1.5 text-xs font-bold text-white hover:bg-ssci-rose-hover"
          >
            Mulai Kalibrasi
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </section>
      )}

      {/* Strip progres terpadu — border 2x2 rapi di mobile */}
      <section
        aria-label="Ringkasan progres siswa"
        className="grid grid-cols-2 overflow-hidden rounded-xl border border-ssci-border bg-white sm:grid-cols-4"
      >
        <div className="border-b border-r border-ssci-border p-4 sm:border-b-0">
          <p className="text-xs text-ssci-subtle">Gelar &amp; XP</p>
          <p className="mt-1 text-base font-extrabold text-ssci-ink">
            {titleInfo.name}
          </p>
          <p className="mt-0.5 text-xs text-ssci-muted tabular-nums">
            {activeStudent.xp}
            {titleInfo.nextXp ? ` / ${titleInfo.nextXp} XP` : " XP (Master)"}
          </p>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-ssci-subtle-bg">
            <div
              className="h-full rounded-full bg-ssci-rose transition-[width] duration-300"
              style={{ width: `${xpPct}%` }}
            />
          </div>
        </div>

        <div className="border-b border-ssci-border p-4 sm:border-b-0 sm:border-r">
          <p className="text-xs text-ssci-subtle">Streak harian</p>
          <p className="mt-1 text-xl font-extrabold text-ssci-ink tabular-nums">
            {activeStudent.streak} hari
          </p>
          <p className="mt-0.5 text-xs text-ssci-muted tabular-nums">
            {activeStudent.streakFreezeLeft} freeze · rekor{" "}
            {activeStudent.longestStreak ?? activeStudent.streak} hr
          </p>
        </div>

        <div className="border-r border-ssci-border p-4">
          <p className="text-xs text-ssci-subtle">Rating &amp; Bintang</p>
          <p className="mt-1 text-xl font-extrabold text-ssci-ink tabular-nums">
            {activeStudent.puzzleRating}
          </p>
          <p className="mt-0.5 inline-flex items-center gap-1 text-xs text-ssci-muted tabular-nums">
            <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
            {totalStars} bintang · {activeStudent.solvedPuzzleIds.length} soal
          </p>
        </div>

        <div className="p-4">
          <p className="text-xs text-ssci-subtle">Materi &amp; Rush</p>
          <p className="mt-1 text-xl font-extrabold text-ssci-ink tabular-nums">
            {completedLessonsCount} / {lessons.length}
          </p>
          <p className="mt-0.5 text-xs text-ssci-muted tabular-nums">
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
          <div className="flex min-w-0 flex-col items-start justify-between gap-3 rounded-xl border border-ssci-border bg-white p-4 sm:flex-row sm:items-center">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 text-xs font-bold text-ssci-rose-ink">
                  <Calendar className="h-3.5 w-3.5" />
                  Puzzle Harian SSCI
                </span>
                <span className="notation-chip">ELO {dailyPuzzle.rating}</span>
                {dailySolved && (
                  <span className="rounded-full border border-ssci-success-border bg-ssci-success-soft px-2 py-0.5 text-xs font-semibold text-ssci-success">
                    Tuntas
                  </span>
                )}
              </div>
              <p className="mt-1 break-words text-sm font-bold text-ssci-ink">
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
              className="inline-flex min-h-[38px] shrink-0 items-center gap-1 rounded-md bg-ssci-rose px-3.5 py-2 text-xs font-semibold text-white hover:bg-ssci-rose-hover"
            >
              {dailySolved ? "Lihat" : "Pecahkan"}
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <div className="flex min-w-0 flex-col items-start justify-between gap-3 rounded-xl border border-ssci-border bg-white p-4 sm:flex-row sm:items-center">
          <div className="min-w-0">
            <span className="inline-flex items-center gap-1 text-xs font-bold text-ssci-muted">
              {weakestTheme.acc !== null && weakestTheme.acc < 60 ? (
                <AlertTriangle className="h-3.5 w-3.5 text-ssci-rose-ink" />
              ) : (
                <Target className="h-3.5 w-3.5 text-ssci-rose-ink" />
              )}
              Latih Tema Terlemah
            </span>
            <p className="mt-1 break-words text-sm font-bold text-ssci-ink">
              {PUZZLE_THEME_LABELS[weakestTheme.theme].id} (
              {PUZZLE_THEME_LABELS[weakestTheme.theme].en})
              {weakestTheme.acc !== null && (
                <span className="ml-1.5 font-mono text-xs text-ssci-rose-ink tabular-nums">
                  {weakestTheme.acc}%
                </span>
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onOpenPuzzleTheme(weakestTheme.theme)}
            className="inline-flex min-h-[38px] shrink-0 items-center gap-1 rounded-md border border-ssci-border-strong bg-white px-3.5 py-2 text-xs font-semibold text-ssci-ink hover:bg-ssci-subtle-bg"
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
          className="flex items-start gap-3 rounded-xl border border-ssci-border bg-white p-4 text-left transition-colors hover:border-ssci-rose hover:bg-ssci-rose-soft/40"
        >
          <div className="rounded-lg bg-ssci-rose-soft p-2 text-ssci-rose">
            <Brain className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-bold text-ssci-ink">
                Bank Latihan Ulang
              </p>
              {srsDueCount > 0 && (
                <span className="rounded-full bg-ssci-rose px-2 py-0.5 text-xs font-extrabold text-white tabular-nums">
                  {srsDueCount} siap
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs text-ssci-muted">
              Ulang puzzle salah &amp; blunder partaimu (jadwal 1/3/7/14 hari).
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate("review")}
          className="flex items-start gap-3 rounded-xl border border-ssci-border bg-white p-4 text-left transition-colors hover:border-ssci-rose hover:bg-ssci-rose-soft/40"
        >
          <div className="rounded-lg bg-ssci-subtle-bg p-2 text-ssci-ink">
            <BarChart3 className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-ssci-ink">
              Analisis Partai (PGN)
            </p>
            <p className="mt-0.5 text-xs text-ssci-muted">
              Review Blunder/Brilian Stockfish + mode Perbaiki Blunder interaktif.
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate("vision")}
          className="flex items-start gap-3 rounded-xl border border-ssci-border bg-white p-4 text-left transition-colors hover:border-ssci-rose hover:bg-ssci-rose-soft/40"
        >
          <div className="rounded-lg bg-emerald-50 p-2 text-emerald-700">
            <Compass className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-ssci-ink">
              Visi Papan &amp; FIDE
            </p>
            <p className="mt-0.5 text-xs text-ssci-muted">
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
          <section className="rounded-xl border border-ssci-border bg-white p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-bold text-ssci-ink">
                  PR &amp; Tugas dari Pelatih
                </h2>
                <p className="mt-0.5 text-xs text-ssci-subtle">
                  Selesaikan setiap bagian untuk mendapatkan bonus XP dan
                  lencana Rajin PR.
                </p>
              </div>
              <span className="notation-chip">
                {classAssignments.length} tugas
              </span>
            </div>

            {classAssignments.length === 0 ? (
              <p className="mt-4 rounded-lg border border-dashed border-ssci-border-strong bg-ssci-bg px-4 py-6 text-center text-sm text-ssci-muted">
                Belum ada PR baru untuk kelasmu. Kamu bisa lanjut latihan
                mandiri di menu Materi atau Taktik.
              </p>
            ) : (
              <div className="mt-4 divide-y divide-ssci-border">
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
                          <h3 className="text-sm font-bold text-ssci-ink">
                            {asg.title}
                          </h3>
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                              prog.completed
                                ? "border-ssci-success-border bg-ssci-success-soft text-ssci-success"
                                : "border-ssci-rose-border bg-ssci-rose-soft text-ssci-rose-ink"
                            }`}
                          >
                            {prog.completed ? "Tuntas" : "Aktif"}
                          </span>
                        </div>
                        <span className="notation-chip">+{asg.xpBonus} XP</span>
                      </div>

                      <p className="mt-1 flex items-center gap-1.5 text-xs text-ssci-subtle tabular-nums">
                        <CalendarClock className="h-3.5 w-3.5" />
                        Tenggat {formatTanggalId(asg.dueDate)} · {asg.coachName}
                      </p>

                      <div className="mt-3 space-y-2">
                        {targetLesson && (
                          <div className="flex items-center justify-between gap-3 rounded-lg bg-ssci-bg px-3.5 py-2">
                            <div className="flex items-center gap-2 text-xs font-medium text-ssci-ink">
                              <CheckCircle2
                                className={`h-4 w-4 shrink-0 ${
                                  prog.lessonDone
                                    ? "text-ssci-success"
                                    : "text-ssci-border-strong"
                                }`}
                              />
                              <span>Materi: {targetLesson.title}</span>
                            </div>
                            <button
                              type="button"
                              onClick={() => onOpenLesson(targetLesson.id)}
                              className="shrink-0 rounded-md bg-ssci-rose px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-ssci-rose-hover"
                            >
                              {prog.lessonDone ? "Ulangi" : "Kerjakan"}
                            </button>
                          </div>
                        )}

                        {asg.puzzleTargetCount > 0 && (
                          <div className="flex items-center justify-between gap-3 rounded-lg bg-ssci-bg px-3.5 py-2">
                            <div className="flex items-center gap-2 text-xs font-medium text-ssci-ink tabular-nums">
                              <CheckCircle2
                                className={`h-4 w-4 shrink-0 ${
                                  prog.puzzlesDone >= asg.puzzleTargetCount
                                    ? "text-ssci-success"
                                    : "text-ssci-border-strong"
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
                              className="shrink-0 rounded-md border border-ssci-border-strong bg-white px-3 py-1.5 text-xs font-semibold text-ssci-ink transition-colors hover:bg-ssci-subtle-bg"
                            >
                              Latihan
                            </button>
                          </div>
                        )}

                        {targetDrill && (
                          <div className="flex items-center justify-between gap-3 rounded-lg bg-ssci-bg px-3.5 py-2">
                            <div className="flex items-center gap-2 text-xs font-medium text-ssci-ink">
                              <CheckCircle2
                                className={`h-4 w-4 shrink-0 ${
                                  prog.drillDone
                                    ? "text-ssci-success"
                                    : "text-ssci-border-strong"
                                }`}
                              />
                              <span>Drill: {targetDrill.title}</span>
                            </div>
                            <button
                              type="button"
                              onClick={() => onOpenDrill(targetDrill.id)}
                              className="shrink-0 rounded-md border border-ssci-border-strong bg-white px-3 py-1.5 text-xs font-semibold text-ssci-ink transition-colors hover:bg-ssci-subtle-bg"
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
          <section className="rounded-xl border border-ssci-border bg-white p-5">
            <div className="flex items-baseline justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-bold text-ssci-ink">
                  Kurikulum 3 tahap SSCI
                </h2>
                <p className="mt-0.5 text-xs text-ssci-subtle">
                  Pilih tahap materi sesuai level latihanmu saat ini.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate("lessons")}
                className="text-xs font-semibold text-ssci-rose-ink hover:underline"
              >
                Semua materi →
              </button>
            </div>

            <div className="mt-3 divide-y divide-ssci-border">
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
                    className="-mx-2 flex w-full items-center justify-between gap-4 rounded-md px-2 py-3 text-left transition-colors hover:bg-ssci-bg"
                  >
                    <div>
                      <p className="text-sm font-bold text-ssci-ink">
                        {lvl.name}{" "}
                        <span className="ml-1 font-mono text-xs font-semibold text-ssci-rose-ink tabular-nums">
                          ({doneCount}/{trackLessons.length})
                        </span>
                      </p>
                      <p className="mt-0.5 text-xs text-ssci-muted">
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
          <section className="rounded-xl border border-ssci-border bg-white p-5">
            <h2 className="font-display text-base font-bold text-ssci-ink">
              Peringkat mingguan kelas
            </h2>
            <p className="mt-0.5 text-xs text-ssci-subtle">{activeClass.name}</p>

            <div className="mt-3 overflow-x-auto">
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr className="border-b border-ssci-border-strong text-left text-xs font-semibold text-ssci-subtle">
                    <th className="py-2 pr-2">#</th>
                    <th className="py-2 pr-2">Siswa</th>
                    <th className="py-2 text-right">XP Minggu Ini</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ssci-border">
                  {classLeaderboard.map((stu, idx) => {
                    const isMe = stu.id === activeStudent.id;
                    return (
                      <tr
                        key={stu.id}
                        className={isMe ? "bg-ssci-rose-soft" : undefined}
                      >
                        <td className="py-2.5 pr-2 font-mono text-xs text-ssci-muted tabular-nums">
                          {idx + 1}
                        </td>
                        <td className="py-2.5 pr-2 font-semibold text-ssci-ink">
                          {stu.name}
                          {isMe && (
                            <span className="ml-1.5 rounded-full border border-ssci-rose-border bg-white px-2 py-0.5 text-xs font-semibold text-ssci-rose-ink">
                              Kamu
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 text-right font-mono text-xs font-bold text-ssci-ink tabular-nums">
                          {stu.weeklyXp} XP
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <section className="rounded-xl border border-ssci-border bg-white p-5">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="font-display text-base font-bold text-ssci-ink">
                Lencana pencapaian
              </h2>
              <span className="font-mono text-xs text-ssci-subtle tabular-nums">
                {activeStudent.earnedBadgeIds.length}/{BADGES.length}
              </span>
            </div>

            <ul className="mt-3 divide-y divide-ssci-border">
              {BADGES.map((badge) => {
                const unlocked = activeStudent.earnedBadgeIds.includes(
                  badge.id
                );
                return (
                  <li
                    key={badge.id}
                    className="flex items-start justify-between gap-3 py-3 first:pt-1 last:pb-0"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span
                          className={`inline-flex h-7 w-7 items-center justify-center rounded-md border ${
                            unlocked
                              ? "border-ssci-rose-border bg-ssci-rose-soft"
                              : "border-ssci-border bg-ssci-bg opacity-60"
                          }`}
                        >
                          {renderBadgeIcon(badge.icon, unlocked)}
                        </span>
                        <span className="text-sm font-bold text-ssci-ink">
                          {badge.title}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-ssci-muted">
                        {badge.description}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full border px-2 py-0.5 text-xs font-semibold ${
                        unlocked
                          ? "border-ssci-success-border bg-ssci-success-soft text-ssci-success"
                          : "border-ssci-border bg-ssci-bg text-ssci-subtle"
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
