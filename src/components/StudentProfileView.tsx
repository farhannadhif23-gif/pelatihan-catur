"use client";

import React, { useEffect, useState } from "react";
import {
  CalendarCheck2,
  Check,
  Copy,
  ExternalLink,
  Flame,
  KeyRound,
  Palette,
  Share2,
  Star,
  Trophy,
  Volume2,
  VolumeX,
  Zap,
} from "lucide-react";
import { BOARD_THEME_PALETTES } from "@/components/ChessBoard";
import { PipoMascot } from "@/components/PipoMascot";
import { useSsci } from "@/lib/store";
import {
  ATTENDANCE_STATUS_META,
  getSsciTitle,
  PUZZLE_THEME_LABELS,
  type BoardTheme,
  type PublicAttendanceRecord,
  type PuzzleTheme,
  type SppLedgerEntry,
  type StudentSppSummary,
} from "@/types/ssci";

interface StudentProfileViewProps {
  username: string;
  isOwnAccount: boolean;
  onStartPlacement?: () => void;
}

const BOARD_THEME_OPTIONS: Array<{ id: BoardTheme; label: string; desc: string }> = [
  { id: "wood", label: "Kayu Klasik", desc: "Hangat & nyaman di mata" },
  { id: "green", label: "Hijau Turnamen", desc: "Standar klub & FIDE" },
  { id: "blue", label: "Biru Modern", desc: "Bersih & kontras tinggi" },
];

export function StudentProfileView({
  username,
  isOwnAccount,
  onStartPlacement,
}: StudentProfileViewProps) {
  const {
    activeStudent,
    activeClass,
    soundMuted,
    ttsEnabled,
    boardTheme,
    toggleSoundMuted,
    toggleTtsEnabled,
    setBoardTheme,
  } = useSsci();

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [pwMsg, setPwMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pwBusy, setPwBusy] = useState(false);

  const [reportUrl, setReportUrl] = useState<string | null>(null);
  const [reportBusy, setReportBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [reportNotice, setReportNotice] = useState<string | null>(null);
  const [sppSummary, setSppSummary] = useState<StudentSppSummary | null>(null);
  const [attendanceRows, setAttendanceRows] = useState<PublicAttendanceRecord[]>([]);
  const [sppLedgerRows, setSppLedgerRows] = useState<
    Array<Omit<SppLedgerEntry, "recordedBy">>
  >([]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetch(`/api/attendance?studentId=${encodeURIComponent(activeStudent.id)}`, {
        cache: "no-store",
      }).then((r) => (r.ok ? r.json() : null)),
      fetch(`/api/spp?studentId=${encodeURIComponent(activeStudent.id)}`, {
        cache: "no-store",
      }).then((r) => (r.ok ? r.json() : null)),
    ])
      .then(
        ([attData, sppData]: [
          { records?: PublicAttendanceRecord[]; summary?: StudentSppSummary } | null,
          {
            summary?: StudentSppSummary;
            ledger?: Array<Omit<SppLedgerEntry, "recordedBy">>;
          } | null,
        ]) => {
          if (cancelled) return;
          if (attData?.records) setAttendanceRows(attData.records);
          if (sppData?.summary) setSppSummary(sppData.summary);
          else if (attData?.summary) setSppSummary(attData.summary);
          if (sppData?.ledger) setSppLedgerRows(sppData.ledger);
        }
      )
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [activeStudent.id]);

  const titleInfo = getSsciTitle(activeStudent.xp);
  const totalStars = Object.values(activeStudent.puzzleStars ?? {}).reduce(
    (a, b) => a + b,
    0
  );
  const allThemes = Object.keys(PUZZLE_THEME_LABELS) as PuzzleTheme[];

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setPwMsg(null);
    if (newPassword.length < 6) {
      setPwMsg({ ok: false, text: "Password baru minimal 6 karakter." });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwMsg({ ok: false, text: "Konfirmasi password baru tidak cocok." });
      return;
    }
    setPwBusy(true);
    try {
      const res = await fetch("/api/auth/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "change_own_password",
          currentPassword,
          newPassword,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setPwMsg({
          ok: false,
          text: data.error ?? "Gagal mengganti password.",
        });
      } else {
        setPwMsg({ ok: true, text: "Password berhasil diperbarui!" });
        setCurrentPassword("");
        setNewPassword("");
        setConfirmPassword("");
      }
    } catch {
      setPwMsg({ ok: false, text: "Gagal terhubung ke server." });
    } finally {
      setPwBusy(false);
    }
  }

  async function copyReportLink(url: string) {
    setCopied(false);
    try {
      if (!navigator.clipboard) throw new Error("Clipboard unavailable");
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setReportNotice("Tautan rapor tersalin.");
    } catch {
      setReportNotice("Tautan sudah tersedia. Pilih teksnya untuk menyalin secara manual.");
    }
  }

  async function handleGenerateReportLink() {
    setReportBusy(true);
    setCopied(false);
    setReportNotice(null);
    try {
      const res = await fetch("/api/reports/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ studentId: activeStudent.id }),
      });
      if (res.ok) {
        const data = (await res.json()) as { path: string };
        const full =
          typeof window !== "undefined"
            ? `${window.location.origin}${data.path}`
            : data.path;
        setReportUrl(full);
        await copyReportLink(full);
      } else {
        setReportNotice("Tautan rapor belum berhasil dibuat. Coba lagi.");
      }
    } catch {
      setReportNotice("Tautan rapor belum berhasil dibuat. Periksa koneksi lalu coba lagi.");
    } finally {
      setReportBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[#e4dfd8] pb-5">
        <div className="flex items-center gap-3.5">
          <PipoMascot mood="happy" size={56} className="shrink-0" />
          <div>
            <h1 className="font-display text-2xl font-extrabold text-[#161b26]">
              {activeStudent.name}
            </h1>
            <p className="text-sm text-[#525b6c]">
              @{username} · {activeClass.name} · {activeStudent.age} tahun ·{" "}
              <strong className="text-[#a4343f]">{titleInfo.name}</strong>
            </p>
          </div>
        </div>
        {onStartPlacement && (
          <button
            type="button"
            onClick={onStartPlacement}
            className="rounded-md border border-[#cfc8be] bg-white px-3.5 py-2 text-xs font-semibold text-[#161b26] hover:bg-[#f1ede8]"
          >
            {activeStudent.placementDone
              ? "Ulangi Kalibrasi Level"
              : "Ikuti Kuis Kalibrasi Level"}
          </button>
        )}
      </header>

      {/* Ringkasan Statistik */}
      <section className="grid grid-cols-2 overflow-hidden rounded-xl border border-[#e4dfd8] bg-white sm:grid-cols-4">
        <div className="border-b border-r border-[#e4dfd8] p-4 sm:border-b-0">
          <p className="inline-flex items-center gap-1 text-xs text-[#667085]">
            <Trophy className="h-3.5 w-3.5 text-[#a4343f]" />
            Total XP / Rating
          </p>
          <p className="mt-1 font-mono text-xl font-extrabold text-[#161b26] tabular-nums">
            {activeStudent.xp} XP
          </p>
          <p className="text-xs text-[#525b6c] tabular-nums">
            Rating Taktik {activeStudent.puzzleRating}
          </p>
        </div>
        <div className="border-b border-[#e4dfd8] p-4 sm:border-b-0 sm:border-r">
          <p className="inline-flex items-center gap-1 text-xs text-[#667085]">
            <Flame className="h-3.5 w-3.5 text-[#c04954]" />
            Streak &amp; Rekor
          </p>
          <p className="mt-1 font-mono text-xl font-extrabold text-[#161b26] tabular-nums">
            {activeStudent.streak} hari
          </p>
          <p className="text-xs text-[#525b6c] tabular-nums">
            Terpanjang: {activeStudent.longestStreak ?? activeStudent.streak} hr
          </p>
        </div>
        <div className="border-r border-[#e4dfd8] p-4">
          <p className="inline-flex items-center gap-1 text-xs text-[#667085]">
            <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
            Bintang Puzzle
          </p>
          <p className="mt-1 font-mono text-xl font-extrabold text-[#161b26] tabular-nums">
            {totalStars}
          </p>
          <p className="text-xs text-[#525b6c] tabular-nums">
            {activeStudent.solvedPuzzleIds.length} soal selesai
          </p>
        </div>
        <div className="p-4">
          <p className="inline-flex items-center gap-1 text-xs text-[#667085]">
            <Zap className="h-3.5 w-3.5 text-[#c04954]" />
            Puzzle Rush &amp; Bot
          </p>
          <p className="mt-1 font-mono text-xl font-extrabold text-[#161b26] tabular-nums">
            {activeStudent.puzzleRushBest ?? 0}
          </p>
          <p className="text-xs text-[#525b6c] tabular-nums">
            {Object.values(activeStudent.sparringWins ?? {}).reduce(
              (a, b) => a + b,
              0
            )}{" "}
            menang sparring
          </p>
        </div>
      </section>

      <div className="grid items-start gap-6 lg:grid-cols-2">
        {/* Preferensi Papan & Audio */}
        <section className="rounded-xl border border-[#e4dfd8] bg-white p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Palette className="h-4 w-4 text-[#a4343f]" />
            <h2 className="font-display text-base font-bold text-[#161b26]">
              Tema Papan &amp; Audio Pribadi
            </h2>
          </div>
          <p className="text-xs text-[#667085]">
            Tersimpan khusus di perangkatmu dan tidak mengubah setelan siswa lain.
          </p>

          <div className="grid gap-2.5 sm:grid-cols-3">
            {BOARD_THEME_OPTIONS.map((opt) => {
              const pal = BOARD_THEME_PALETTES[opt.id];
              const active = boardTheme === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setBoardTheme(opt.id)}
                  className={`rounded-lg border p-3 text-left transition-colors ${
                    active
                      ? "border-[#c04954] bg-[#fdf2f3]"
                      : "border-[#e4dfd8] bg-[#faf8f5] hover:border-[#cfc8be]"
                  }`}
                >
                  <div className="grid h-8 w-8 grid-cols-2 overflow-hidden rounded border border-[#161b26]/20">
                    <span style={{ backgroundColor: pal.light }} />
                    <span style={{ backgroundColor: pal.dark }} />
                    <span style={{ backgroundColor: pal.dark }} />
                    <span style={{ backgroundColor: pal.light }} />
                  </div>
                  <p className="mt-2 text-xs font-bold text-[#161b26]">
                    {opt.label}
                  </p>
                  <p className="text-xs text-[#667085]">{opt.desc}</p>
                </button>
              );
            })}
          </div>

          <div className="space-y-2 border-t border-[#e4dfd8] pt-3">
            <button
              type="button"
              onClick={toggleSoundMuted}
              aria-pressed={!soundMuted}
              className="flex w-full items-center justify-between rounded-lg border border-[#e4dfd8] bg-[#faf8f5] px-3.5 py-2.5 text-xs font-semibold text-[#161b26] hover:bg-[#f1ede8]"
            >
              <span className="inline-flex items-center gap-2">
                {soundMuted ? (
                  <VolumeX className="h-4 w-4 text-[#667085]" />
                ) : (
                  <Volume2 className="h-4 w-4 text-[#c04954]" />
                )}
                Efek Suara Papan (SFX)
              </span>
              <span className={soundMuted ? "text-[#667085]" : "text-[#176644]"}>
                {soundMuted ? "Mati" : "Aktif"}
              </span>
            </button>

            <button
              type="button"
              onClick={toggleTtsEnabled}
              aria-pressed={ttsEnabled}
              className="flex w-full items-center justify-between rounded-lg border border-[#e4dfd8] bg-[#faf8f5] px-3.5 py-2.5 text-xs font-semibold text-[#161b26] hover:bg-[#f1ede8]"
            >
              <span className="inline-flex items-center gap-2">
                <Volume2
                  className={`h-4 w-4 ${
                    ttsEnabled ? "text-[#c04954]" : "text-[#667085]"
                  }`}
                />
                Suara Pembaca Bahasa Indonesia (TTS)
              </span>
              <span className={ttsEnabled ? "text-[#176644]" : "text-[#667085]"}>
                {ttsEnabled ? "Aktif" : "Mati"}
              </span>
            </button>
          </div>
        </section>

        {/* Rapor Orang Tua + Ganti Password */}
        <div className="space-y-5">
          <section className="rounded-xl border border-[#e4dfd8] bg-white p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Share2 className="h-4 w-4 text-[#a4343f]" />
              <h2 className="font-display text-base font-bold text-[#161b26]">
                Rapor Mingguan Orang Tua
              </h2>
            </div>
            <p className="text-xs leading-relaxed text-[#525b6c]">
              Buat tautan baca-saja bertanda tangan aman (berlaku 30 hari) agar
              orang tua bisa melihat perkembangan {allThemes.length} tema taktik, status PR, dan
              cetak PDF tanpa perlu login.
            </p>
            <button
              type="button"
              onClick={handleGenerateReportLink}
              disabled={reportBusy}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md bg-[#161b26] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2a3245] disabled:opacity-60"
            >
              <Share2 className="h-3.5 w-3.5" />
              {reportBusy
                ? "Menyiapkan tautan rapor..."
                : "Buat Tautan Rapor Orang Tua"}
            </button>
            <p role="status" className="text-xs text-[#525b6c]">{reportNotice}</p>

            {reportUrl && (
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[#e4dfd8] bg-[#faf8f5] p-2.5 text-xs">
                <span className="min-w-0 flex-1 select-all break-all font-mono text-[#161b26]">
                  {reportUrl}
                </span>
                <button
                  type="button"
                  onClick={() => void copyReportLink(reportUrl)}
                  className="inline-flex items-center gap-1 rounded border border-[#cfc8be] bg-white px-2.5 py-1 font-semibold text-[#161b26] hover:bg-[#f1ede8]"
                >
                  {copied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-700" />
                      Tersalin
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Salin
                    </>
                  )}
                </button>
                <a
                  href={reportUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded bg-[#c04954] px-2.5 py-1 font-semibold text-white hover:bg-[#a73a44]"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Buka
                </a>
              </div>
            )}
          </section>

          {isOwnAccount && (
            <section className="rounded-xl border border-[#e4dfd8] bg-white p-5">
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-[#a4343f]" />
                <h2 className="font-display text-base font-bold text-[#161b26]">
                  Ganti Password Akun
                </h2>
              </div>
              <form onSubmit={handleChangePassword} className="mt-3 space-y-3">
                <div>
                  <label
                    htmlFor="profile-current-pw"
                    className="block text-xs font-semibold text-[#525b6c]"
                  >
                    Password Saat Ini
                  </label>
                  <input
                    id="profile-current-pw"
                    type="password"
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    className="mt-1 w-full rounded-md border border-[#cfc8be] bg-white px-3 py-2 text-sm text-[#161b26]"
                  />
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="profile-new-pw"
                      className="block text-xs font-semibold text-[#525b6c]"
                    >
                      Password Baru (min. 6)
                    </label>
                    <input
                      id="profile-new-pw"
                      type="password"
                      required
                      minLength={6}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      className="mt-1 w-full rounded-md border border-[#cfc8be] bg-white px-3 py-2 text-sm text-[#161b26]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="profile-confirm-pw"
                      className="block text-xs font-semibold text-[#525b6c]"
                    >
                      Ulangi Password Baru
                    </label>
                    <input
                      id="profile-confirm-pw"
                      type="password"
                      required
                      minLength={6}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      className="mt-1 w-full rounded-md border border-[#cfc8be] bg-white px-3 py-2 text-sm text-[#161b26]"
                    />
                  </div>
                </div>
                {pwMsg && (
                  <p
                    className={`rounded-md px-3 py-2 text-xs font-semibold ${
                      pwMsg.ok
                        ? "bg-emerald-50 text-emerald-800"
                        : "bg-rose-50 text-rose-800"
                    }`}
                  >
                    {pwMsg.text}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={pwBusy}
                  className="inline-flex min-h-[38px] items-center rounded-md bg-[#c04954] px-4 py-2 text-xs font-semibold text-white hover:bg-[#a73a44] disabled:opacity-60"
                >
                  {pwBusy ? "Menyimpan..." : "Simpan Password Baru"}
                </button>
              </form>
            </section>
          )}
        </div>
      </div>

      {/* Kuota SPP & Kehadiran Kelas Online */}
      {sppSummary && (
        <section className="rounded-xl border border-[#e4dfd8] bg-white p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CalendarCheck2 className="h-4 w-4 text-[#a4343f]" />
              <h2 className="font-display text-base font-bold text-[#161b26]">
                Sisa Kuota SPP &amp; Kehadiran Kelas
              </h2>
            </div>
            <span
              className={`rounded-full border px-3 py-1 text-xs font-extrabold tabular-nums ${
                sppSummary.remainingSessions <= 0
                  ? "border-[#fecdca] bg-[#fef3f2] text-[#b42318]"
                  : sppSummary.remainingSessions === 1
                  ? "border-amber-300 bg-amber-50 text-amber-900"
                  : "border-[#bfe6d2] bg-[#edf8f2] text-[#176644]"
              }`}
            >
              Sisa SPP: {sppSummary.remainingSessions} Pertemuan
            </span>
          </div>
          <p className="text-xs text-[#667085] tabular-nums">
            Total dibayar: {sppSummary.totalPurchasedSessions} sesi · Terpakai (Hadir/Alpa):{" "}
            {sppSummary.totalDeductedSessions} · Utuh (Izin/Libur):{" "}
            {sppSummary.excusedSessions + sppSummary.holidaySessions}
          </p>

          {attendanceRows.length > 0 && (
            <div className="grid gap-2 sm:grid-cols-2">
              {attendanceRows.slice(0, 6).map((row) => (
                <div
                  key={row.id}
                  className="flex items-center justify-between rounded-lg border border-[#e4dfd8] bg-[#faf8f5] px-3 py-2 text-xs"
                >
                  <div>
                    <p className="font-mono font-bold text-[#161b26] tabular-nums">
                      {row.sessionDate}
                    </p>
                    {row.note && (
                      <p className="text-xs text-[#667085]">{row.note}</p>
                    )}
                  </div>
                  <span className="font-semibold text-[#a4343f]">
                    {ATTENDANCE_STATUS_META[row.status]?.badgeText ?? row.status}
                  </span>
                </div>
              ))}
            </div>
          )}

          {sppLedgerRows.length > 0 && (
            <p className="text-xs text-[#525b6c] tabular-nums">
              Transaksi terakhir: {sppLedgerRows[0].paymentDate} (
              <span
                className={
                  sppLedgerRows[0].deltaSessions > 0
                    ? "font-semibold text-[#176644]"
                    : "font-semibold text-[#a4343f]"
                }
              >
                {sppLedgerRows[0].deltaSessions > 0
                  ? `+${sppLedgerRows[0].deltaSessions}`
                  : sppLedgerRows[0].deltaSessions}{" "}
                sesi
              </span>
              )
            </p>
          )}
        </section>
      )}

      {/* Akurasi Tema Taktik */}
      <section className="rounded-xl border border-[#e4dfd8] bg-white p-5">
        <h2 className="font-display text-base font-bold text-[#161b26]">
          Akurasi {allThemes.length} Tema Taktik
        </h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {allThemes.map((th) => {
            const st = activeStudent.themeStats[th] ?? {
              solved: 0,
              attempts: 0,
            };
            const pct =
              st.attempts > 0
                ? Math.round((st.solved / st.attempts) * 100)
                : null;
            return (
              <div
                key={th}
                className="rounded-lg border border-[#e4dfd8] bg-[#faf8f5] p-3"
              >
                <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                  <span className="text-[#161b26]">
                    {PUZZLE_THEME_LABELS[th].id}
                  </span>
                  <span className="font-mono text-[#a4343f] tabular-nums">
                    {pct === null ? "—" : `${pct}%`}
                  </span>
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-[#e9e4dc]">
                  <div
                    className="h-full rounded-full bg-[#c04954] transition-[width] duration-300"
                    style={{ width: `${pct ?? 0}%` }}
                  />
                </div>
                <p className="mt-1.5 text-xs text-[#667085] tabular-nums">
                  {st.solved} benar / {st.attempts} percobaan
                </p>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
