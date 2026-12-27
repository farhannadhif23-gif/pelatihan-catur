import React from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { PrintReportButton } from "@/components/PrintReportButton";
import {
  INITIAL_ASSIGNMENTS,
  INITIAL_CLASSES,
  SEED_LESSONS,
} from "@/data/curriculum";
import { INITIAL_STUDENTS } from "@/data/student-roster";
import { readReportShareToken } from "@/lib/auth";
import {
  getReportTokenVersion,
  getStudentSppSummary,
  getWorkspacePayload,
  listGameSummaries,
  listPublicStudentAttendance,
  listSppLedgerEntries,
  listSrsCards,
  toPublicSppEntry,
} from "@/lib/db/repository";
import { formatTanggalId } from "@/lib/format-tanggal";
import { resolveSchoolStudents } from "@/lib/school-roster";
import { todayWibIso } from "@/lib/security";
import { Logo } from "@/components/ui/Logo";
import { StatusPill } from "@/components/ui/StatusPill";
import {
  ATTENDANCE_STATUS_META,
  getSsciTitle,
  PUZZLE_THEME_LABELS,
  type Assignment,
  type ClassRoom,
  type Lesson,
  type PuzzleTheme,
} from "@/types/ssci";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Rapor Siswa — SSCI Learn",
  robots: { index: false, follow: false },
};

export default async function ParentReportPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const claims = readReportShareToken(token);
  const studentId = claims?.studentId ?? null;
  const liveVersion = studentId ? await getReportTokenVersion(studentId) : 0;

  if (!studentId || !claims || claims.version !== liveVersion) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-ssci-bg px-4 py-12 text-ssci-ink">
        <div className="w-full max-w-md rounded-2xl border border-ssci-border bg-white p-8 text-center">
          <h1 className="font-display text-xl font-extrabold text-ssci-ink">
            Tautan Rapor Tidak Valid atau Kedaluwarsa
          </h1>
          <p className="mt-2 text-sm text-ssci-muted">
            Tautan rapor orang tua berlaku selama 30 hari dan dilindungi tanda
            tangan kriptografi. Minta pelatih atau siswa untuk membuat tautan
            baru di portal SSCI Learn.
          </p>
          <Link
            href="/"
            className="mt-5 inline-flex min-h-[40px] items-center rounded-md bg-ssci-rose px-5 py-2 text-sm font-semibold text-white hover:bg-ssci-rose-hover"
          >
            Kembali ke Beranda SSCI
          </Link>
        </div>
      </main>
    );
  }

  const ws = (await getWorkspacePayload()) ?? {};
  const roster = resolveSchoolStudents(ws, {
    production: process.env.NODE_ENV === "production",
    fallback: INITIAL_STUDENTS,
  });
  const students = roster.ok ? roster.students : [];
  const classes = Array.isArray(ws.classes)
    ? (ws.classes as ClassRoom[])
    : INITIAL_CLASSES;
  const assignments = Array.isArray(ws.assignments)
    ? (ws.assignments as Assignment[])
    : INITIAL_ASSIGNMENTS;
  const lessons = Array.isArray(ws.lessons)
    ? (ws.lessons as Lesson[])
    : SEED_LESSONS;

  const student = students.find((s) => s.id === studentId);

  if (!student) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-ssci-bg px-4 py-12 text-ssci-ink">
        <div className="w-full max-w-md rounded-2xl border border-ssci-border bg-white p-8 text-center">
          <h1 className="font-display text-xl font-extrabold text-ssci-ink">
            Data Siswa Tidak Ditemukan
          </h1>
          <p className="mt-2 text-sm text-ssci-muted">
            Profil siswa mungkin sudah dihapus atau belum disinkronkan oleh
            pelatih.
          </p>
          <Link
            href="/"
            className="mt-5 inline-flex min-h-[40px] items-center rounded-md bg-ssci-rose px-5 py-2 text-sm font-semibold text-white hover:bg-ssci-rose-hover"
          >
            Kembali ke Beranda SSCI
          </Link>
        </div>
      </main>
    );
  }

  const classroom =
    classes.find((c) => c.id === student.classId) ?? classes[0];
  const classAssignments = assignments.filter(
    (a) => a.classId === student.classId
  );
  const [recentGames, srsCards, sppSummary, publicAttendance, rawSppLedger] =
    await Promise.all([
      listGameSummaries(student.id),
      listSrsCards(student.id),
      getStudentSppSummary(student.id),
      listPublicStudentAttendance(student.id, 12),
      listSppLedgerEntries({ studentId: student.id, limit: 10 }),
    ]);
  const sppLedger = rawSppLedger.map(toPublicSppEntry);
  const todayIso = todayWibIso();
  const todayAttendance = publicAttendance.find((a) => a.sessionDate === todayIso);

  const titleInfo = getSsciTitle(student.xp);
  const totalStars = Object.values(student.puzzleStars ?? {}).reduce(
    (a, b) => a + b,
    0
  );
  const completedLessons = Object.keys(student.completedLessons ?? {}).length;
  const masteredSrs = srsCards.filter((c) => c.status === "mastered").length;
  const avgAccuracy =
    recentGames.length > 0
      ? Math.round(
          recentGames.reduce((sum, g) => sum + g.playerAccuracy, 0) /
            recentGames.length
        )
      : null;

  const allThemes = Object.keys(PUZZLE_THEME_LABELS) as PuzzleTheme[];
  const themeRows = allThemes.map((t) => {
    const st = student.themeStats[t] ?? { attempts: 0, solved: 0 };
    const acc =
      st.attempts > 0 ? Math.round((st.solved / st.attempts) * 100) : null;
    return { theme: t, ...st, acc };
  });

  const weakest = themeRows
    .filter((r) => r.attempts > 0)
    .sort((a, b) => (a.acc ?? 100) - (b.acc ?? 100))[0];

  return (
    <main className="min-h-screen bg-ssci-bg px-4 py-8 text-ssci-ink print:bg-white print:p-0">
      <div className="mx-auto max-w-4xl space-y-6 rounded-2xl border border-ssci-border bg-white p-6 sm:p-8 print:border-0 print:p-4">
        {/* Header Rapor */}
        <header className="flex flex-wrap items-start justify-between gap-4 border-b border-ssci-border pb-5">
          <div className="flex items-center gap-3.5">
            <Logo size={48} />
            <div>
              <p className="text-xs font-bold text-ssci-rose-ink">
                Rapor Perkembangan Belajar Orang Tua
              </p>
              <h1 className="font-display text-2xl font-extrabold text-ssci-ink">
                {student.name}
              </h1>
              <p className="text-xs text-ssci-muted">
                Sekolah Satya Catur Indonesia · {classroom?.name ?? "Kelas SSCI"}{" "}
                · Pelatih: {classroom?.coachName ?? "Pelatih SSCI"} · Dicetak:{" "}
                {todayWibIso()} (WIB)
              </p>
            </div>
          </div>

          <PrintReportButton />
        </header>

        {/* Ringkasan KPI */}
        <section className="grid grid-cols-2 overflow-hidden rounded-xl border border-ssci-border bg-ssci-canvas sm:grid-cols-4">
          <div className="border-b border-r border-ssci-border p-4 sm:border-b-0">
            <p className="text-xs text-ssci-subtle">Gelar &amp; Total XP</p>
            <p className="mt-1 font-display text-lg font-extrabold text-ssci-ink">
              {titleInfo.name}
            </p>
            <p className="font-mono text-xs text-ssci-muted tabular-nums">
              {student.xp} XP (+{student.weeklyXp} minggu ini)
            </p>
          </div>
          <div className="border-b border-ssci-border p-4 sm:border-b-0 sm:border-r">
            <p className="text-xs text-ssci-subtle">Rating Taktik &amp; Bintang</p>
            <p className="mt-1 font-mono text-xl font-extrabold text-ssci-rose-ink tabular-nums">
              {student.puzzleRating}
            </p>
            <p className="text-xs text-ssci-muted tabular-nums">
              {totalStars} bintang · {(student.solvedPuzzleIds ?? []).length} puzzle
            </p>
          </div>
          <div className="border-r border-ssci-border p-4">
            <p className="text-xs text-ssci-subtle">Konsistensi (Streak)</p>
            <p className="mt-1 font-mono text-xl font-extrabold text-ssci-ink tabular-nums">
              {student.streak} hari
            </p>
            <p className="text-xs text-ssci-muted tabular-nums">
              Rekor: {student.longestStreak ?? student.streak} hari
            </p>
          </div>
          <div className="p-4">
            <p className="text-xs text-ssci-subtle">Materi &amp; Akurasi Partai</p>
            <p className="mt-1 font-mono text-xl font-extrabold text-ssci-ink tabular-nums">
              {completedLessons}/{lessons.length}
            </p>
            <p className="text-xs text-ssci-muted tabular-nums">
              {avgAccuracy !== null
                ? `Rata-rata partai ${avgAccuracy}%`
                : `SRS mastered: ${masteredSrs}/${srsCards.length}`}
            </p>
          </div>
        </section>

        {/* Kuota SPP & Kehadiran Kelas Online (Privat Per Anak — Tanpa Nama Pengajar) */}
        <section className="rounded-xl border border-ssci-border bg-ssci-canvas p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-bold text-ssci-ink">
                Informasi Kuota SPP &amp; Kehadiran Kelas Online
              </h2>
              <p className="text-xs text-ssci-subtle">
                Hadir &amp; Alpa memotong 1 jatah pertemuan · Izin &amp; Kelas Diliburkan tidak memotong kuota SPP.
              </p>
            </div>
            <div
              className={`rounded-lg border px-4 py-2 text-right ${
                sppSummary.remainingSessions <= 0
                  ? "border-ssci-danger-border bg-ssci-danger-soft text-ssci-danger"
                  : sppSummary.remainingSessions === 1
                  ? "border-amber-300 bg-amber-50 text-amber-900"
                  : "border-ssci-success-border bg-ssci-success-soft text-ssci-success"
              }`}
            >
              <p className="text-xs font-semibold">Sisa Jatah SPP Ananda</p>
              <p className="font-mono text-xl font-extrabold tabular-nums">
                {sppSummary.remainingSessions} Pertemuan
              </p>
            </div>
          </div>

          {todayAttendance && (
            <div className="rounded-lg border border-ssci-border bg-white px-4 py-2.5 text-xs font-semibold text-ssci-ink">
              Status Hari Ini ({todayIso}):{" "}
              <span className="text-ssci-rose-ink">
                {ATTENDANCE_STATUS_META[todayAttendance.status].badgeText}
              </span>
              {todayAttendance.note ? ` — "${todayAttendance.note}"` : ""}
            </div>
          )}

          <div className="grid grid-cols-3 gap-2 text-center text-xs">
            <div className="rounded-lg border border-ssci-border bg-white p-2.5">
              <p className="text-ssci-subtle">Total Paket Dibayar</p>
              <p className="mt-0.5 font-mono text-base font-extrabold text-ssci-ink tabular-nums">
                {sppSummary.totalPurchasedSessions} sesi
              </p>
            </div>
            <div className="rounded-lg border border-ssci-border bg-white p-2.5">
              <p className="text-ssci-subtle">Terpakai (Hadir/Alpa)</p>
              <p className="mt-0.5 font-mono text-base font-extrabold text-ssci-rose-ink tabular-nums">
                {sppSummary.totalDeductedSessions} sesi
              </p>
            </div>
            <div className="rounded-lg border border-ssci-border bg-white p-2.5">
              <p className="text-ssci-subtle">Utuh (Izin/Libur)</p>
              <p className="mt-0.5 font-mono text-base font-extrabold text-ssci-success tabular-nums">
                {sppSummary.excusedSessions + sppSummary.holidaySessions} sesi
              </p>
            </div>
          </div>

          {publicAttendance.length > 0 && (
            <div className="overflow-x-auto rounded-lg border border-ssci-border bg-white">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="border-b border-ssci-border bg-ssci-bg text-ssci-muted">
                  <tr>
                    <th className="px-3 py-2 font-semibold">Tanggal</th>
                    <th className="px-3 py-2 font-semibold">Status</th>
                    <th className="px-3 py-2 font-semibold">Potongan SPP</th>
                    <th className="px-3 py-2 font-semibold">Catatan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ssci-border">
                  {publicAttendance.map((att) => (
                    <tr key={att.id}>
                      <td className="px-3 py-2 font-mono tabular-nums">{formatTanggalId(att.sessionDate)}</td>
                      <td className="px-3 py-2 font-semibold">
                        {ATTENDANCE_STATUS_META[att.status]?.label ?? att.status}
                      </td>
                      <td className="px-3 py-2 font-mono tabular-nums">
                        {att.sppDeducted === 1 ? "-1 sesi" : "0 (utuh)"}
                      </td>
                      <td className="px-3 py-2 text-ssci-muted">
                        {att.note || "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {sppLedger.length > 0 && (
            <div className="text-xs text-ssci-muted">
              <p className="font-semibold text-ssci-ink">Riwayat Pengisian SPP Terakhir:</p>
              <ul className="mt-1 space-y-1">
                {sppLedger.slice(0, 5).map((item) => (
                  <li key={item.id} className="tabular-nums">
                    • {item.paymentDate}:{" "}
                    <strong
                      className={
                        item.deltaSessions > 0 ? "text-ssci-success" : "text-ssci-rose-ink"
                      }
                    >
                      {item.deltaSessions > 0
                        ? `+${item.deltaSessions}`
                        : item.deltaSessions}{" "}
                      sesi
                    </strong>{" "}
                    {item.amountIdr
                      ? `(Rp ${item.amountIdr.toLocaleString("id-ID")}) `
                      : ""}
                    — {item.note || "Paket SPP"}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        {/* Saran Fokus Orang Tua */}
        <section className="rounded-xl border border-ssci-rose-border bg-ssci-rose-soft p-4">
          <h2 className="text-sm font-bold text-ssci-rose-ink">
            Catatan Rekomendasi Latihan di Rumah
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-ssci-ink">
            {weakest && weakest.acc !== null && weakest.acc < 70
              ? `Ananda ${student.name.split(" ")[0]} menunjukkan perkembangan baik dengan rating taktik ${student.puzzleRating}. Untuk minggu ini, disarankan berlatih 10–15 menit per hari pada tema ${PUZZLE_THEME_LABELS[weakest.theme].id} (${PUZZLE_THEME_LABELS[weakest.theme].en}, akurasi saat ini ${weakest.acc}%) dan menyelesaikan kartu Bank Latihan Ulang (SRS).`
              : `Ananda ${student.name.split(" ")[0]} konsisten berlatih dengan total ${student.xp} XP dan ${completedLessons} materi selesai. Pertahankan latihan 5 puzzle per hari dan 1 partai sparring Stockfish + review blunder.`}
          </p>
        </section>

        {/* Breakdown Tema Taktik */}
        <section>
          <h2 className="font-display text-base font-bold text-ssci-ink">
            Akurasi {allThemes.length} Tema Taktik Catur
          </h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {themeRows.map((row) => {
              const isWeak = row.acc !== null && row.acc < 60;
              return (
                <div
                  key={row.theme}
                  className="rounded-lg border border-ssci-border bg-ssci-canvas p-3"
                >
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span className="text-ssci-ink">
                      {PUZZLE_THEME_LABELS[row.theme].id} (
                      {PUZZLE_THEME_LABELS[row.theme].en})
                    </span>
                    <span
                      className={`font-mono tabular-nums ${
                        row.acc === null
                          ? "text-ssci-subtle"
                          : isWeak
                          ? "text-ssci-rose-ink"
                          : "text-ssci-success"
                      }`}
                    >
                      {row.acc === null ? "Belum dicoba" : `${row.acc}%`}
                    </span>
                  </div>
                  <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-[var(--illust-e9e4dc)]">
                    <div
                      className={`h-full rounded-full ${
                        isWeak ? "bg-ssci-rose" : "bg-ssci-success"
                      }`}
                      style={{ width: `${row.acc ?? 0}%` }}
                    />
                  </div>
                  <p className="mt-1 text-xs text-ssci-subtle tabular-nums">
                    {row.solved} benar dari {row.attempts} percobaan
                  </p>
                </div>
              );
            })}
          </div>
        </section>

        {/* Status PR Mingguan */}
        <section>
          <h2 className="font-display text-base font-bold text-ssci-ink">
            Status PR &amp; Tugas Kelas ({classAssignments.length})
          </h2>
          {classAssignments.length === 0 ? (
            <p className="mt-2 text-xs text-ssci-subtle">
              Belum ada PR aktif pada kelas ini.
            </p>
          ) : (
            <div className="mt-3 divide-y divide-ssci-border rounded-xl border border-ssci-border">
              {classAssignments.map((asg) => {
                const prog = student.assignmentProgress[asg.id];
                const done = Boolean(prog?.completed);
                return (
                  <div
                    key={asg.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs"
                  >
                    <div>
                      <p className="font-bold text-ssci-ink">{asg.title}</p>
                      <p className="text-ssci-subtle tabular-nums">
                        Tenggat: {formatTanggalId(asg.dueDate)} · Pelatih: {asg.coachName} ·
                        Puzzle: {prog?.puzzlesDone ?? 0}/{asg.puzzleTargetCount}
                      </p>
                    </div>
                    <StatusPill tone={done ? "success" : "rose"}>
                      {done ? "Tuntas" : "Sedang Dikerjakan"}
                    </StatusPill>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Partai Terakhir Dianalisis */}
        {recentGames.length > 0 && (
          <section>
            <h2 className="font-display text-base font-bold text-ssci-ink">
              Riwayat Analisis Partai Terbaru ({Math.min(5, recentGames.length)})
            </h2>
            <div className="mt-3 overflow-x-auto rounded-xl border border-ssci-border">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="border-b border-ssci-border bg-ssci-canvas text-ssci-muted">
                  <tr>
                    <th className="px-3.5 py-2.5 font-semibold">Lawan</th>
                    <th className="px-3 py-2.5 font-semibold">Warna</th>
                    <th className="px-3 py-2.5 font-semibold">Akurasi</th>
                    <th className="px-3 py-2.5 font-semibold">Blunder</th>
                    <th className="px-3 py-2.5 font-semibold">Tanggal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ssci-border">
                  {recentGames.slice(0, 5).map((g) => (
                    <tr key={g.id}>
                      <td className="px-3.5 py-2.5 font-semibold text-ssci-ink">
                        {g.opponentName}
                      </td>
                      <td className="px-3 py-2.5 text-ssci-muted">
                        {g.playerColor === "white" ? "Putih" : "Hitam"}
                      </td>
                      <td className="px-3 py-2.5 font-mono font-bold text-ssci-success tabular-nums">
                        {g.playerAccuracy}%
                      </td>
                      <td className="px-3 py-2.5 font-mono text-ssci-rose-ink tabular-nums">
                        {g.blunderCount}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-ssci-subtle tabular-nums">
                        {formatTanggalId(g.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-ssci-border pt-4 text-xs text-ssci-subtle">
          <span>
            Rapor resmi baca-saja · Sekolah Satya Catur Indonesia (SSCI Learn)
          </span>
          <span>Usia siswa: {student.age} tahun · Rekor Puzzle Rush: {student.puzzleRushBest ?? 0}</span>
        </footer>
      </div>
    </main>
  );
}
