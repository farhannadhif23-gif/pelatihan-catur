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
import { Button } from "@/components/ui/Button";
import { PipoMascot } from "@/components/PipoMascot";
import { formatTanggalId } from "@/lib/format-tanggal";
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

  async function handleRevokeReportLink() {
    setReportBusy(true);
    setReportNotice(null);
    try {
      const res = await fetch("/api/reports/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ studentId: activeStudent.id, action: "revoke" }),
      });
      if (res.ok) {
        setReportUrl("");
        setCopied(false);
        setReportNotice("Tautan rapor lama sudah dicabut.");
      } else {
        setReportNotice("Tautan rapor belum berhasil dicabut. Coba lagi.");
      }
    } catch {
      setReportNotice("Tautan rapor belum berhasil dicabut. Periksa koneksi lalu coba lagi.");
    } finally {
      setReportBusy(false);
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
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-ssci-border pb-5">
        <div className="flex items-center gap-3.5">
          <PipoMascot mood="happy" size={56} className="shrink-0" />
          <div>
            <h1 className="font-display text-2xl font-extrabold text-ssci-ink">
              {activeStudent.name}
            </h1>
            <p className="text-sm text-ssci-muted">
              @{username} · {activeClass.name} · {activeStudent.age} tahun ·{" "}
              <strong className="text-ssci-rose-ink">{titleInfo.name}</strong>
            </p>
          </div>
        </div>
        {onStartPlacement && (
          <button
            type="button"
            onClick={onStartPlacement}
            className="rounded-md border border-ssci-border-strong bg-white px-3.5 py-2 text-xs font-semibold text-ssci-ink hover:bg-ssci-subtle-bg"
          >
            {activeStudent.placementDone
              ? "Ulangi Kalibrasi Level"
              : "Ikuti Kuis Kalibrasi Level"}
          </button>
        )}
      </header>

      {/* Ringkasan Statistik */}
      <section className="grid grid-cols-2 overflow-hidden rounded-xl border border-ssci-border bg-white sm:grid-cols-4">
        <div className="border-b border-r border-ssci-border p-4 sm:border-b-0">
          <p className="inline-flex items-center gap-1 text-xs text-ssci-subtle">
            <Trophy className="h-3.5 w-3.5 text-ssci-rose-ink" />
            Total XP / Rating
          </p>
          <p className="mt-1 font-mono text-xl font-extrabold text-ssci-ink tabular-nums">
            {activeStudent.xp} XP
          </p>
          <p className="text-xs text-ssci-muted tabular-nums">
            Rating Taktik {activeStudent.puzzleRating}
          </p>
        </div>
        <div className="border-b border-ssci-border p-4 sm:border-b-0 sm:border-r">
          <p className="inline-flex items-center gap-1 text-xs text-ssci-subtle">
            <Flame className="h-3.5 w-3.5 text-ssci-rose" />
            Streak &amp; Rekor
          </p>
          <p className="mt-1 font-mono text-xl font-extrabold text-ssci-ink tabular-nums">
            {activeStudent.streak} hari
          </p>
          <p className="text-xs text-ssci-muted tabular-nums">
            Terpanjang: {activeStudent.longestStreak ?? activeStudent.streak} hr
          </p>
        </div>
        <div className="border-r border-ssci-border p-4">
          <p className="inline-flex items-center gap-1 text-xs text-ssci-subtle">
            <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
            Bintang Puzzle
          </p>
          <p className="mt-1 font-mono text-xl font-extrabold text-ssci-ink tabular-nums">
            {totalStars}
          </p>
          <p className="text-xs text-ssci-muted tabular-nums">
            {activeStudent.solvedPuzzleIds.length} soal selesai
          </p>
        </div>
        <div className="p-4">
          <p className="inline-flex items-center gap-1 text-xs text-ssci-subtle">
            <Zap className="h-3.5 w-3.5 text-ssci-rose" />
            Puzzle Rush &amp; Bot
          </p>
          <p className="mt-1 font-mono text-xl font-extrabold text-ssci-ink tabular-nums">
            {activeStudent.puzzleRushBest ?? 0}
          </p>
          <p className="text-xs text-ssci-muted tabular-nums">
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
        <section className="rounded-xl border border-ssci-border bg-white p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Palette className="h-4 w-4 text-ssci-rose-ink" />
            <h2 className="font-display text-base font-bold text-ssci-ink">
              Tema Papan &amp; Audio Pribadi
            </h2>
          </div>
          <p className="text-xs text-ssci-subtle">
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
                  aria-pressed={active}
                  onClick={() => setBoardTheme(opt.id)}
                  className={`rounded-lg border p-3 text-left transition-colors ${
                    active
                      ? "border-ssci-rose bg-ssci-rose-soft"
                      : "border-ssci-border bg-ssci-canvas hover:border-ssci-border-strong"
                  }`}
                >
                  <div className="grid h-8 w-8 grid-cols-2 overflow-hidden rounded border border-ssci-ink/20">
                    <span style={{ backgroundColor: pal.light }} />
                    <span style={{ backgroundColor: pal.dark }} />
                    <span style={{ backgroundColor: pal.dark }} />
                    <span style={{ backgroundColor: pal.light }} />
                  </div>
                  <p className="mt-2 text-xs font-bold text-ssci-ink">
                    {opt.label}
                  </p>
                  <p className="text-xs text-ssci-subtle">{opt.desc}</p>
                </button>
              );
            })}
          </div>

          <div className="space-y-2 border-t border-ssci-border pt-3">
            <button
              type="button"
              onClick={toggleSoundMuted}
              aria-pressed={!soundMuted}
              className="flex w-full items-center justify-between rounded-lg border border-ssci-border bg-ssci-canvas px-3.5 py-2.5 text-xs font-semibold text-ssci-ink hover:bg-ssci-subtle-bg"
            >
              <span className="inline-flex items-center gap-2">
                {soundMuted ? (
                  <VolumeX className="h-4 w-4 text-ssci-subtle" />
                ) : (
                  <Volume2 className="h-4 w-4 text-ssci-rose" />
                )}
                Efek Suara Papan (SFX)
              </span>
              <span className={soundMuted ? "text-ssci-subtle" : "text-ssci-success"}>
                {soundMuted ? "Mati" : "Aktif"}
              </span>
            </button>

            <button
              type="button"
              onClick={toggleTtsEnabled}
              aria-pressed={ttsEnabled}
              className="flex w-full items-center justify-between rounded-lg border border-ssci-border bg-ssci-canvas px-3.5 py-2.5 text-xs font-semibold text-ssci-ink hover:bg-ssci-subtle-bg"
            >
              <span className="inline-flex items-center gap-2">
                <Volume2
                  className={`h-4 w-4 ${
                    ttsEnabled ? "text-ssci-rose" : "text-ssci-subtle"
                  }`}
                />
                Suara Pembaca Bahasa Indonesia (TTS)
              </span>
              <span className={ttsEnabled ? "text-ssci-success" : "text-ssci-subtle"}>
                {ttsEnabled ? "Aktif" : "Mati"}
              </span>
            </button>
          </div>
        </section>

        {/* Rapor Orang Tua + Ganti Password */}
        <div className="space-y-5">
          <section className="rounded-xl border border-ssci-border bg-white p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Share2 className="h-4 w-4 text-ssci-rose-ink" />
              <h2 className="font-display text-base font-bold text-ssci-ink">
                Rapor Mingguan Orang Tua
              </h2>
            </div>
            <p className="text-xs leading-relaxed text-ssci-muted">
              Buat tautan baca-saja bertanda tangan aman (berlaku 30 hari) agar
              orang tua bisa melihat perkembangan {allThemes.length} tema taktik, status PR, dan
              cetak PDF tanpa perlu login.
            </p>
            <button
              type="button"
              onClick={handleGenerateReportLink}
              disabled={reportBusy}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md bg-ssci-ink px-4 py-2 text-xs font-semibold text-white hover:bg-ssci-ink-hover disabled:opacity-60"
            >
              <Share2 className="h-3.5 w-3.5" />
              {reportBusy
                ? "Menyiapkan tautan rapor..."
                : "Buat Tautan Rapor Orang Tua"}
            </button>
            <button
              type="button"
              onClick={() => void handleRevokeReportLink()}
              disabled={reportBusy}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-ssci-border-strong bg-white px-4 py-2 text-xs font-semibold text-ssci-ink hover:bg-ssci-subtle-bg disabled:opacity-60"
            >
              Cabut tautan
            </button>
            <p role="status" className="text-xs text-ssci-muted">{reportNotice}</p>

            {reportUrl && (
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-ssci-border bg-ssci-canvas p-2.5 text-xs">
                <span className="min-w-0 flex-1 select-all break-all font-mono text-ssci-ink">
                  {reportUrl}
                </span>
                <button
                  type="button"
                  onClick={() => void copyReportLink(reportUrl)}
                  className="inline-flex items-center gap-1 rounded border border-ssci-border-strong bg-white px-2.5 py-1 font-semibold text-ssci-ink hover:bg-ssci-subtle-bg"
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
                  className="inline-flex items-center gap-1 rounded bg-ssci-rose px-2.5 py-1 font-semibold text-white hover:bg-ssci-rose-hover"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Buka
                </a>
              </div>
            )}
          </section>

          {isOwnAccount && (
            <section className="rounded-xl border border-ssci-border bg-white p-5">
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-ssci-rose-ink" />
                <h2 className="font-display text-base font-bold text-ssci-ink">
                  Ganti Password Akun
                </h2>
              </div>
              <form onSubmit={handleChangePassword} className="mt-3 space-y-3">
                <div>
                  <label
                    htmlFor="profile-current-pw"
                    className="block text-xs font-semibold text-ssci-muted"
                  >
                    Password Saat Ini
                  </label>
                  <input
                    id="profile-current-pw"
                    name="current-password"
                    type="password"
                    autoComplete="current-password"
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    className="mt-1 w-full rounded-md border border-ssci-border-strong bg-white px-3 py-2 text-sm text-ssci-ink"
                  />
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="profile-new-pw"
                      className="block text-xs font-semibold text-ssci-muted"
                    >
                      Password Baru (min. 6)
                    </label>
                    <input
                      id="profile-new-pw"
                      name="new-password"
                      type="password"
                      autoComplete="new-password"
                      required
                      minLength={6}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      className="mt-1 w-full rounded-md border border-ssci-border-strong bg-white px-3 py-2 text-sm text-ssci-ink"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="profile-confirm-pw"
                      className="block text-xs font-semibold text-ssci-muted"
                    >
                      Ulangi Password Baru
                    </label>
                    <input
                      id="profile-confirm-pw"
                      name="confirm-password"
                      type="password"
                      autoComplete="new-password"
                      required
                      minLength={6}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      className="mt-1 w-full rounded-md border border-ssci-border-strong bg-white px-3 py-2 text-sm text-ssci-ink"
                    />
                  </div>
                </div>
                {pwMsg && (
                  <p
                    role={pwMsg.ok ? "status" : "alert"}
                    className={`rounded-md px-3 py-2 text-xs font-semibold ${
                      pwMsg.ok
                        ? "bg-emerald-50 text-emerald-800"
                        : "bg-rose-50 text-rose-800"
                    }`}
                  >
                    {pwMsg.text}
                  </p>
                )}
                <Button type="submit" disabled={pwBusy}>
                  {pwBusy ? "Menyimpan..." : "Simpan Password Baru"}
                </Button>
              </form>
            </section>
          )}
        </div>
      </div>

      {/* Kuota SPP & Kehadiran Kelas Online */}
      {sppSummary && (
        <section className="rounded-xl border border-ssci-border bg-white p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CalendarCheck2 className="h-4 w-4 text-ssci-rose-ink" />
              <h2 className="font-display text-base font-bold text-ssci-ink">
                Sisa Kuota SPP &amp; Kehadiran Kelas
              </h2>
            </div>
            <span
              className={`rounded-full border px-3 py-1 text-xs font-extrabold tabular-nums ${
                sppSummary.remainingSessions <= 0
                  ? "border-ssci-danger-border bg-ssci-danger-soft text-ssci-danger"
                  : sppSummary.remainingSessions === 1
                  ? "border-amber-300 bg-amber-50 text-amber-900"
                  : "border-ssci-success-border bg-ssci-success-soft text-ssci-success"
              }`}
            >
              Sisa SPP: {sppSummary.remainingSessions} Pertemuan
            </span>
          </div>
          <p className="text-xs text-ssci-subtle tabular-nums">
            Total dibayar: {sppSummary.totalPurchasedSessions} sesi · Terpakai (Hadir/Alpa):{" "}
            {sppSummary.totalDeductedSessions} · Utuh (Izin/Libur):{" "}
            {sppSummary.excusedSessions + sppSummary.holidaySessions}
          </p>

          {attendanceRows.length > 0 && (
            <div className="grid gap-2 sm:grid-cols-2">
              {attendanceRows.slice(0, 6).map((row) => (
                <div
                  key={row.id}
                  className="flex items-center justify-between rounded-lg border border-ssci-border bg-ssci-canvas px-3 py-2 text-xs"
                >
                  <div>
                    <p className="font-mono font-bold text-ssci-ink tabular-nums">
                      {formatTanggalId(row.sessionDate)}
                    </p>
                    {row.note && (
                      <p className="text-xs text-ssci-subtle">{row.note}</p>
                    )}
                  </div>
                  <span className="font-semibold text-ssci-rose-ink">
                    {ATTENDANCE_STATUS_META[row.status]?.badgeText ?? row.status}
                  </span>
                </div>
              ))}
            </div>
          )}

          {sppLedgerRows.length > 0 && (
            <p className="text-xs text-ssci-muted tabular-nums">
              Transaksi terakhir: {formatTanggalId(sppLedgerRows[0].paymentDate)} (
              <span
                className={
                  sppLedgerRows[0].deltaSessions > 0
                    ? "font-semibold text-ssci-success"
                    : "font-semibold text-ssci-rose-ink"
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
      <section className="rounded-xl border border-ssci-border bg-white p-5">
        <h2 className="font-display text-base font-bold text-ssci-ink">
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
                className="rounded-lg border border-ssci-border bg-ssci-canvas p-3"
              >
                <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                  <span className="text-ssci-ink">
                    {PUZZLE_THEME_LABELS[th].id}
                  </span>
                  <span className="font-mono text-ssci-rose-ink tabular-nums">
                    {pct === null ? "—" : `${pct}%`}
                  </span>
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-[var(--illust-e9e4dc)]">
                  <div
                    className="h-full rounded-full bg-ssci-rose transition-[width] duration-300"
                    style={{ width: `${pct ?? 0}%` }}
                  />
                </div>
                <p className="mt-1.5 text-xs text-ssci-subtle tabular-nums">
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
