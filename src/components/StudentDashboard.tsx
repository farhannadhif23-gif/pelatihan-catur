"use client";

import React from "react";
import { CalendarClock, CheckCircle2 } from "lucide-react";
import { BADGES } from "@/data/curriculum";
import { useSsci } from "@/lib/store";
import {
  getSsciTitle,
  PUZZLE_THEME_LABELS,
  type PuzzleTheme,
} from "@/types/ssci";

interface StudentDashboardProps {
  onOpenLesson: (lessonId: string) => void;
  onOpenPuzzleTheme: (theme?: PuzzleTheme) => void;
  onOpenDrill: (drillId?: string) => void;
  onNavigate: (tab: "lessons" | "puzzles" | "practice") => void;
}

const BADGE_MARKS: Record<string, string> = {
  star: "01",
  flame: "3D",
  zap: "5P",
  trophy: "BT",
  shield: "PR",
};

export function StudentDashboard({
  onOpenLesson,
  onOpenPuzzleTheme,
  onOpenDrill,
  onNavigate,
}: StudentDashboardProps) {
  const { activeStudent, activeClass, assignments, lessons, drills, students } =
    useSsci();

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

  const classAssignments = assignments.filter(
    (a) => a.classId === activeStudent.classId
  );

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
      num: "01",
      name: "Basic",
      subtitle: "Dasar permainan, pembukaan, dan skakmat baris belakang.",
      track: "Pemula" as const,
    },
    {
      num: "02",
      name: "Intermediate",
      subtitle: "Taktik Garpu (Fork), Paku (Pin), dan Tusuk Sate.",
      track: "Taktik Dasar" as const,
    },
    {
      num: "03",
      name: "Advance",
      subtitle: "Endgame, konversi keunggulan, dan analisis posisi.",
      track: "Endgame & Strategi" as const,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header kerja langsung — tanpa marketing hero di dalam app */}
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[#e4dfd8] pb-5">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-[#161b26] sm:text-3xl">
            Halo, {activeStudent.name.split(" ")[0]}
          </h1>
          <p className="mt-1 text-sm text-[#525b6c]">
            {activeClass.name} · {activeClass.schedule} · Pelatih:{" "}
            {activeClass.coachName}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {nextLesson && (
            <button
              type="button"
              onClick={() => onOpenLesson(nextLesson.id)}
              className="inline-flex min-h-[40px] items-center rounded-md bg-[#c04954] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#a73a44]"
            >
              Lanjut: {nextLesson.title}
            </button>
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

      {/* Strip progres terpadu (satu kontainer, bukan 4 kartu terpisah) */}
      <section
        aria-label="Ringkasan progres siswa"
        className="grid grid-cols-2 divide-y divide-[#e4dfd8] overflow-hidden rounded-xl border border-[#e4dfd8] bg-white sm:grid-cols-4 sm:divide-x sm:divide-y-0"
      >
        <div className="p-4">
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

        <div className="p-4">
          <p className="text-xs text-[#667085]">Streak harian</p>
          <p className="mt-1 text-xl font-extrabold text-[#161b26] tabular-nums">
            {activeStudent.streak} hari
          </p>
          <p className="mt-0.5 text-xs text-[#525b6c] tabular-nums">
            {activeStudent.streakFreezeLeft} streak freeze tersisa
          </p>
        </div>

        <div className="p-4">
          <p className="text-xs text-[#667085]">Rating taktik</p>
          <p className="mt-1 text-xl font-extrabold text-[#161b26] tabular-nums">
            {activeStudent.puzzleRating}
          </p>
          <p className="mt-0.5 text-xs text-[#525b6c] tabular-nums">
            {activeStudent.solvedPuzzleIds.length} puzzle terselesaikan
          </p>
        </div>

        <div className="p-4">
          <p className="text-xs text-[#667085]">Materi selesai</p>
          <p className="mt-1 text-xl font-extrabold text-[#161b26] tabular-nums">
            {completedLessonsCount} / {lessons.length}
          </p>
          <p className="mt-0.5 text-xs text-[#525b6c] tabular-nums">
            {activeStudent.completedDrillIds.length} drill selesai
          </p>
        </div>
      </section>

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

          {/* Daftar Jalur Kurikulum (daftar datar, bukan 3 kartu ikon) */}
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
                    onClick={() => onNavigate("lessons")}
                    className="flex w-full items-center justify-between gap-4 py-3 text-left transition-colors hover:bg-[#f7f5f2] -mx-2 px-2 rounded-md"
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
                            <span className="ml-1.5 rounded-full border border-[#f3cfd3] bg-white px-2 py-0.5 text-[11px] font-semibold text-[#a4343f]">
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
                        <span className="notation-chip">
                          {BADGE_MARKS[badge.icon] ?? "SS"}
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
                      className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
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
