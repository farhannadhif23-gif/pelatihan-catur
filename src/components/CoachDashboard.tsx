"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Chess } from "chess.js";
import {
  AlertTriangle,
  BarChart3,
  BookPlus,
  Brain,
  Check,
  CheckCircle2,
  ClipboardList,
  Compass,
  Download,
  Plus,
  RefreshCw,
  Share2,
  Trash2,
  Users,
} from "lucide-react";
import dynamic from "next/dynamic";
import { ChessBoard } from "@/components/ChessBoard";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Button } from "@/components/ui/Button";
import {
  addDaysToIsoDate,
  normalizeSafeVideoUrl,
  sanitizeCsvCell,
  todayWibIso,
} from "@/lib/security";
import { formatTanggalId } from "@/lib/format-tanggal";
import { useSsci } from "@/lib/store";
import {
  getSsciTitle,
  PUZZLE_THEME_LABELS,
  type CoachRadarStudentSummary,
  type PuzzleTheme,
} from "@/types/ssci";

// Loaded on demand: the 1.5k-line builder would otherwise ship with every coach dashboard visit.
const AdminPuzzleBuilder = dynamic(
  () =>
    import("@/components/AdminPuzzleBuilder").then((m) => ({
      default: m.AdminPuzzleBuilder,
    })),
  {
    loading: () => (
      <div className="rounded-xl border border-ssci-border bg-white p-6 text-sm text-ssci-muted">
        Memuat editor Puzzle Builder...
      </div>
    ),
  }
);

type CoachTab = "monitor" | "assignments" | "editor";

interface CoachDashboardProps {
  sessionUserName?: string;
}

export function CoachDashboard({
  sessionUserName = "Admin SSCI",
}: CoachDashboardProps) {
  const {
    classes,
    students,
    assignments,
    lessons,
    drills,
    boardTheme,
    createAssignment,
    deleteAssignment,
    createCustomLesson,
    addStudent,
  } = useSsci();

  const [pendingDeleteAsg, setPendingDeleteAsg] = useState<{
    id: string;
    title: string;
  } | null>(null);
  const [reportCopiedFor, setReportCopiedFor] = useState<string | null>(null);
  const [reportBusy, setReportBusy] = useState(false);

  const [tab, setTab] = useState<CoachTab>("monitor");
  const [selectedClassId, setSelectedClassId] = useState<string>(
    classes[0]?.id ?? ""
  );
  const [selectedStudentId, setSelectedStudentId] = useState<string>(
    students[0]?.id ?? ""
  );
  const [showNewStuPassword, setShowNewStuPassword] = useState(false);
  const [newStuBusy, setNewStuBusy] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);
  const [reportManualUrl, setReportManualUrl] = useState<string | null>(null);

  const [newStuName, setNewStuName] = useState("");
  const [newStuAge, setNewStuAge] = useState("9");
  // Blank by default: never prefill a shared password that every student would reuse.
  const [newStuPassword, setNewStuPassword] = useState("");
  const [newStuFeedback, setNewStuFeedback] = useState<string | null>(null);

  const [asgTitle, setAsgTitle] = useState("PR Taktik Paku & Skakmat");
  const [asgDueDate, setAsgDueDate] = useState(() =>
    addDaysToIsoDate(todayWibIso(), 7)
  );
  const [asgLessonId, setAsgLessonId] = useState<string>(lessons[1]?.id ?? "");
  const [asgTheme, setAsgTheme] = useState<PuzzleTheme>("pin");
  const [asgPuzzleCount, setAsgPuzzleCount] = useState(3);
  const [asgDrillId, setAsgDrillId] = useState<string>(drills[0]?.id ?? "");
  const [asgSrsCount, setAsgSrsCount] = useState(0);
  const [asgRetryTarget, setAsgRetryTarget] = useState(0);
  const [asgVisionMin, setAsgVisionMin] = useState(0);
  const [asgToast, setAsgToast] = useState<string | null>(null);
  const [radarData, setRadarData] = useState<CoachRadarStudentSummary[]>([]);
  const [loadingRadar, setLoadingRadar] = useState(false);
  const [radarError, setRadarError] = useState(false);
  const radarRevision = React.useRef(0);
  // Tracked so a toast timer never updates state after unmount or hides a newer toast.
  const reportCopiedTimer = React.useRef<number | undefined>(undefined);
  const asgToastTimer = React.useRef<number | undefined>(undefined);

  useEffect(
    () => () => {
      window.clearTimeout(reportCopiedTimer.current);
      window.clearTimeout(asgToastTimer.current);
    },
    []
  );

  const loadRadar = React.useCallback(async () => {
    const revision = ++radarRevision.current;
    setLoadingRadar(true);
    setRadarError(false);
    try {
      const res = await fetch(
        `/api/coach/radar?classId=${encodeURIComponent(selectedClassId)}`,
        { cache: "no-store" }
      );
      if (!res.ok) throw new Error("Radar unavailable");
      const json = (await res.json()) as { radar: CoachRadarStudentSummary[] };
      if (revision === radarRevision.current) {
        setRadarData(json.radar ?? []);
      }
    } catch {
      if (revision === radarRevision.current) {
        setRadarData([]);
        setRadarError(true);
      }
    } finally {
      if (revision === radarRevision.current) setLoadingRadar(false);
    }
  }, [selectedClassId]);

  useEffect(() => {
    setRadarData([]);
    void loadRadar();
    return () => { radarRevision.current += 1; };
  }, [loadRadar]);

  const [editorKind, setEditorKind] = useState<"lesson" | "puzzle">("lesson");
  const [edTitle, setEdTitle] = useState("Latihan Skakmat Menteri & Benteng");
  const [edTrack, setEdTrack] = useState<
    "Pra-Pemula" | "Pemula" | "Taktik Dasar"
  >("Taktik Dasar");
  const [edFenInput, setEdFenInput] = useState(
    "6k1/5ppp/8/8/8/8/3Q1PPP/4R1K1 w - - 0 1"
  );
  const [edBoardFen, setEdBoardFen] = useState(
    "6k1/5ppp/8/8/8/8/3Q1PPP/4R1K1 w - - 0 1"
  );
  const [edRecordedMoves, setEdRecordedMoves] = useState<string[]>(["d2d8"]);
  const [edInstruction, setEdInstruction] = useState(
    "Giliran Putih! Gunakan Menteri untuk langsung menghukum baris belakang Raja Hitam."
  );
  const [edHint, setEdHint] = useState("Gerakkan Menteri dari d2 lurus ke d8!");
  const [edVideoUrl, setEdVideoUrl] = useState("");
  const [edPgnInput, setEdPgnInput] = useState("");
  const [edStatus, setEdStatus] = useState<string | null>(null);

  const classStudents = useMemo(
    () => students.filter((s) => s.classId === selectedClassId),
    [students, selectedClassId]
  );

  const inspectedStudent =
    classStudents.find((s) => s.id === selectedStudentId) ?? classStudents[0];

  const weaknessRows = useMemo(() => {
    if (!inspectedStudent) return [];
    const themes = Object.keys(PUZZLE_THEME_LABELS) as PuzzleTheme[];
    return themes
      .map((t) => {
        const st = inspectedStudent.themeStats[t] ?? { attempts: 0, solved: 0 };
        const acc =
          st.attempts > 0 ? Math.round((st.solved / st.attempts) * 100) : null;
        return { theme: t, ...st, acc };
      })
      .sort((a, b) => (a.acc ?? 101) - (b.acc ?? 101));
  }, [inspectedStudent]);

  function exportClassCsv() {
    const header =
      "Nama,Username,Usia,XP,XP_Mingguan,Streak,Rating_Taktik,Lesson_Selesai";
    const rows = classStudents.map((s) =>
      [
        s.name,
        s.username,
        s.age,
        s.xp,
        s.weeklyXp,
        s.streak,
        s.puzzleRating,
        Object.keys(s.completedLessons).length,
      ]
        .map(sanitizeCsvCell)
        .join(",")
    );
    const csv = [header, ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `laporan-${selectedClassId}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleCopyParentReport(studentId: string) {
    setReportBusy(true);
    setReportError(null);
    setReportManualUrl(null);
    try {
      const res = await fetch("/api/reports/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ studentId }),
      });
      const data = (await res.json().catch(() => null)) as { path?: string } | null;
      if (!res.ok || !data?.path) {
        setReportError("Tautan rapor gagal dibuat. Coba lagi beberapa saat.");
        return;
      }
      const fullUrl =
        typeof window !== "undefined"
          ? `${window.location.origin}${data.path}`
          : data.path;
      const copied = await navigator.clipboard
        ?.writeText(fullUrl)
        .then(() => true, () => false);
      if (copied) {
        setReportCopiedFor(studentId);
        window.clearTimeout(reportCopiedTimer.current);
        reportCopiedTimer.current = window.setTimeout(
          () => setReportCopiedFor(null),
          3000
        );
      } else {
        // Clipboard unavailable (e.g. insecure origin): show the link for a manual copy.
        setReportManualUrl(fullUrl);
      }
    } catch {
      setReportError("Koneksi terputus. Tautan rapor gagal dibuat.");
    } finally {
      setReportBusy(false);
    }
  }

  function handlePublishAssignment(e: React.FormEvent) {
    e.preventDefault();
    if (!asgTitle.trim()) return;
    createAssignment({
      classId: selectedClassId,
      title: asgTitle.trim(),
      coachName: sessionUserName,
      dueDate: asgDueDate,
      lessonId: asgLessonId || undefined,
      puzzleTheme: asgTheme,
      puzzleTargetCount: asgPuzzleCount,
      drillId: asgDrillId || undefined,
      srsTargetCount: asgSrsCount > 0 ? asgSrsCount : undefined,
      retryBlunderTarget: asgRetryTarget > 0 ? asgRetryTarget : undefined,
      visionMinScore: asgVisionMin > 0 ? asgVisionMin : undefined,
      xpBonus: 50,
    });
    setAsgToast(
      "PR berhasil dikirim! Ganti ke Mode Murid untuk melihatnya langsung di Beranda."
    );
    window.clearTimeout(asgToastTimer.current);
    asgToastTimer.current = window.setTimeout(() => setAsgToast(null), 5000);
  }

  function handleLoadFen(nextFen: string) {
    setEdFenInput(nextFen);
    try {
      const c = new Chess(nextFen);
      setEdBoardFen(c.fen());
      setEdRecordedMoves([]);
      setEdStatus(
        "FEN valid! Gerakkan buah di papan untuk merekam langkah kunci solusi."
      );
    } catch {
      setEdStatus("Format FEN belum valid. Pastikan berisi 6 bagian standar FEN.");
    }
  }

  function handleImportPgn() {
    if (!edPgnInput.trim()) return;
    try {
      const fenHeaderMatch = edPgnInput.match(/\[FEN\s+"([^"]+)"\]/i);
      const customStartFen = fenHeaderMatch ? fenHeaderMatch[1].trim() : null;
      const c = new Chess();
      c.loadPgn(edPgnInput.trim());
      const verbose = c.history({ verbose: true });
      if (verbose.length === 0) {
        setEdStatus("PGN kosong atau tidak berisi langkah.");
        return;
      }
      const startFen = customStartFen ?? new Chess().fen();
      const ucis = verbose.map((m) => `${m.from}${m.to}${m.promotion ?? ""}`);
      setEdFenInput(startFen);
      setEdBoardFen(c.fen());
      setEdRecordedMoves(ucis);
      setEdStatus(
        `Berhasil import ${ucis.length} langkah dari PGN${
          customStartFen ? " (dengan header [FEN])" : ""
        }!`
      );
    } catch {
      setEdStatus(
        "Gagal membaca PGN. Pastikan notasi catur standar (contoh: 1. e4 e5 2. Nf3)."
      );
    }
  }

  function handleEditorBoardMove(from: string, to: string) {
    try {
      const c = new Chess(edBoardFen);
      const m = c.move({ from, to, promotion: "q" });
      if (!m) return false;
      const uci = `${m.from}${m.to}${m.promotion ?? ""}`;
      setEdBoardFen(c.fen());
      setEdRecordedMoves((prev) => [...prev, uci]);
      setEdStatus(`Langkah direkam: ${m.san} (${uci}).`);
      return true;
    } catch {
      return false;
    }
  }

  function handlePublishCurriculum(e: React.FormEvent) {
    e.preventDefault();
    if (!edTitle.trim() || edRecordedMoves.length === 0) {
      setEdStatus("Judul dan minimal 1 langkah solusi wajib diisi.");
      return;
    }

    const safeVideo = edVideoUrl.trim()
      ? normalizeSafeVideoUrl(edVideoUrl.trim())
      : null;
    if (edVideoUrl.trim() && !safeVideo) {
      setEdStatus(
        "URL video ditolak. Hanya tautan HTTPS resmi dari YouTube atau Vimeo yang diperbolehkan."
      );
      return;
    }

    createCustomLesson({
      track: edTrack,
      unit: `Materi Khusus ${sessionUserName}`,
      title: edTitle.trim(),
      description: edInstruction.trim(),
      durationMinutes: 3,
      xpReward: 45,
      steps: [
        {
          id: `custom-step-${Date.now()}`,
          type: "challenge",
          title: edTitle.trim(),
          instruction: edInstruction.trim(),
          fen: edFenInput,
          orientation: edFenInput.includes(" b ") ? "black" : "white",
          solutionMoves: edRecordedMoves,
          hintText: edHint.trim() || "Perhatikan langkah paling aktif di papan.",
          successMessage: "Hebat! Kamu menuntaskan tantangan dari Coach!",
          videoUrl: safeVideo ?? undefined,
        },
      ],
    });
    setEdStatus(
      "Materi interaktif berhasil dipublish! Cek di menu Materi pada Pratinjau Portal Siswa."
    );
  }

  if (classes.length === 0) {
    return (
      <div className="rounded-xl border border-ssci-border bg-white p-8 text-center">
        <h1 className="font-display text-2xl font-extrabold text-ssci-ink">
          Belum ada kelas
        </h1>
        <p className="mt-2 text-sm text-ssci-muted">
          Tambahkan kelas dan siswa terlebih dahulu di panel Admin untuk memakai
          LMS Coach.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 border-b border-ssci-border pb-5 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-ssci-ink sm:text-3xl">
            LMS Kelas &amp; Editor Kurikulum SSCI
          </h1>
          <p className="mt-1 text-sm text-ssci-muted">
            Pantau perkembangan siswa, deteksi kelemahan taktik, kirim PR mingguan, dan kelola kurikulum SSCI.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setTab("monitor")}
            aria-pressed={tab === "monitor"}
            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-md border px-3.5 py-2 text-xs font-semibold transition-colors ${
              tab === "monitor"
                ? "border-ssci-rose bg-ssci-rose text-white"
                : "border-ssci-border-strong bg-white text-ssci-muted hover:bg-ssci-subtle-bg hover:text-ssci-ink"
            }`}
          >
            <Users className="h-4 w-4" />
            Monitoring Kelas
          </button>
          <button
            type="button"
            onClick={() => setTab("assignments")}
            aria-pressed={tab === "assignments"}
            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-md border px-3.5 py-2 text-xs font-semibold transition-colors ${
              tab === "assignments"
                ? "border-ssci-rose bg-ssci-rose text-white"
                : "border-ssci-border-strong bg-white text-ssci-muted hover:bg-ssci-subtle-bg hover:text-ssci-ink"
            }`}
          >
            <ClipboardList className="h-4 w-4" />
            Assign PR / Tugas
          </button>
          <button
            type="button"
            onClick={() => setTab("editor")}
            aria-pressed={tab === "editor"}
            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-md border px-3.5 py-2 text-xs font-semibold transition-colors ${
              tab === "editor"
                ? "border-ssci-rose bg-ssci-rose text-white"
                : "border-ssci-border-strong bg-white text-ssci-muted hover:bg-ssci-subtle-bg hover:text-ssci-ink"
            }`}
          >
            <BookPlus className="h-4 w-4" />
            Editor Kurikulum
          </button>
        </div>
      </div>

      {/* Class Selector */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-xs font-semibold text-ssci-subtle">
            Kelas:
          </span>
          {classes.map((cls) => (
            <button
              key={cls.id}
              type="button"
              onClick={() => setSelectedClassId(cls.id)}
              className={`rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors ${
                selectedClassId === cls.id
                  ? "border-ssci-rose bg-ssci-rose-soft text-ssci-rose-ink"
                  : "border-ssci-border-strong bg-white text-ssci-muted hover:bg-ssci-subtle-bg hover:text-ssci-ink"
              }`}
            >
              {cls.name} ({students.filter((s) => s.classId === cls.id).length})
            </button>
          ))}
        </div>
        {tab === "monitor" && (
          <button
            type="button"
            onClick={exportClassCsv}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-ssci-border-strong bg-white px-3.5 py-1.5 text-xs font-semibold text-ssci-ink transition-colors hover:bg-ssci-subtle-bg"
          >
            <Download className="h-3.5 w-3.5" />
            Export Laporan CSV
          </button>
        )}
      </div>

      {/* TAB 1: MONITORING */}
      {tab === "monitor" && (
        <div className="grid items-start gap-6 lg:grid-cols-[1.4fr_1fr]">
          <div className="space-y-4">
            <div className="overflow-x-auto rounded-xl border border-ssci-border bg-white">
              <table className="w-full border-collapse text-left text-sm">
                <thead className="border-b border-ssci-border-strong bg-ssci-bg text-xs font-semibold text-ssci-muted">
                  <tr>
                    <th className="px-4 py-3">Nama Siswa</th>
                    <th className="px-3 py-3">XP Mingguan</th>
                    <th className="px-3 py-3">Streak</th>
                    <th className="px-3 py-3">Rating</th>
                    <th className="px-3 py-3">Aktivitas</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ssci-border">
                  {classStudents.map((stu) => {
                    const selected = inspectedStudent?.id === stu.id;
                    return (
                      <tr
                        key={stu.id}
                        className={
                          selected ? "bg-ssci-rose-soft" : "hover:bg-ssci-bg"
                        }
                      >
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            onClick={() => setSelectedStudentId(stu.id)}
                            aria-pressed={selected}
                            className="text-left font-bold text-ssci-ink hover:text-ssci-rose-ink hover:underline"
                          >
                            {stu.name}
                          </button>
                          <p className="text-xs text-ssci-subtle">
                            @{stu.username} · {stu.age} thn · {getSsciTitle(stu.xp).name}
                          </p>
                        </td>
                        <td className="px-3 py-3 font-mono text-xs font-bold text-ssci-rose-ink tabular-nums">
                          {stu.weeklyXp} XP
                        </td>
                        <td className="px-3 py-3 font-mono text-xs text-ssci-ink tabular-nums">
                          {stu.streak} hr
                        </td>
                        <td className="px-3 py-3 font-mono text-xs font-bold text-ssci-ink tabular-nums">
                          {stu.puzzleRating}
                        </td>
                        <td className="px-3 py-3 text-xs text-ssci-muted">
                          {stu.lastActive}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (newStuBusy || !newStuName.trim()) return;
                if (newStuPassword.length < 6) {
                  setNewStuFeedback("Password awal minimal 6 karakter.");
                  return;
                }
                setNewStuFeedback(null);
                const uname = `${newStuName
                  .trim()
                  .replace(/[^a-zA-Z0-9\s]/g, "")
                  .split(/\s+/)
                  .slice(0, 2)
                  .join("")
                  .toLowerCase()}@ssci.id`;
                const stuId = `stu-${Date.now()}`;

                setNewStuBusy(true);
                try {
                  const res = await fetch("/api/auth/users", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      action: "create",
                      username: uname,
                      name: newStuName.trim(),
                      password: newStuPassword,
                      studentId: stuId,
                    }),
                  });
                  const data = (await res.json()) as {
                    ok?: boolean;
                    error?: string;
                  };
                  if (!res.ok || !data.ok) {
                    setNewStuFeedback(
                      data.error ?? "Gagal membuat akun login siswa."
                    );
                    return;
                  }
                  addStudent(
                    newStuName.trim(),
                    uname,
                    Number(newStuAge) || 9,
                    selectedClassId,
                    stuId
                  );
                  setNewStuFeedback(
                    `Akun login @${uname} aktif dan siap dipakai masuk dengan password yang Anda isi.`
                  );
                  setNewStuName("");
                  setNewStuPassword("");
                } catch {
                  setNewStuFeedback("Gagal menghubungi server akun.");
                } finally {
                  setNewStuBusy(false);
                }
              }}
              className="space-y-3 rounded-xl border border-ssci-border bg-white p-5"
            >
              <h2 className="text-sm font-bold text-ssci-ink">
                Tambah akun login siswa baru
              </h2>
              <div className="grid gap-3 sm:grid-cols-[1fr_88px_140px_auto] sm:items-end">
                <div>
                  <label
                    htmlFor="coach-new-stu-name"
                    className="mb-1 block text-xs font-semibold text-ssci-muted"
                  >
                    Nama lengkap siswa
                  </label>
                  <input
                    id="coach-new-stu-name"
                    type="text"
                    value={newStuName}
                    onChange={(e) => setNewStuName(e.target.value)}
                    placeholder="Contoh: Dafa Ramadhan"
                    className="w-full rounded-md border border-ssci-border-strong bg-white px-3 py-2 text-sm text-ssci-ink"
                  />
                </div>
                <div>
                  <label
                    htmlFor="coach-new-stu-age"
                    className="mb-1 block text-xs font-semibold text-ssci-muted"
                  >
                    Usia
                  </label>
                  <input
                    id="coach-new-stu-age"
                    type="number"
                    min={5}
                    max={18}
                    value={newStuAge}
                    onChange={(e) => setNewStuAge(e.target.value)}
                    className="w-full rounded-md border border-ssci-border-strong bg-white px-2.5 py-2 text-sm text-ssci-ink tabular-nums"
                  />
                </div>
                <div>
                  <label
                    htmlFor="coach-new-stu-pass"
                    className="mb-1 block text-xs font-semibold text-ssci-muted"
                  >
                    Password awal
                  </label>
                  <div className="relative">
                    <input
                      id="coach-new-stu-pass"
                      type={showNewStuPassword ? "text" : "password"}
                      value={newStuPassword}
                      onChange={(e) => setNewStuPassword(e.target.value)}
                      autoComplete="new-password"
                      required
                      minLength={6}
                      aria-describedby="coach-new-stu-pass-hint"
                      className="w-full rounded-md border border-ssci-border-strong bg-white px-3 py-2 pr-24 text-sm text-ssci-ink"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewStuPassword((v) => !v)}
                      aria-pressed={showNewStuPassword}
                      className="absolute inset-y-0 right-0 rounded-md px-3 text-xs font-semibold text-ssci-rose hover:text-ssci-rose-hover"
                    >
                      {showNewStuPassword ? "Sembunyikan" : "Tampilkan"}
                    </button>
                  </div>
                  <p
                    id="coach-new-stu-pass-hint"
                    className="mt-1 text-xs text-ssci-subtle"
                  >
                    Minimal 6 karakter. Bagikan secara pribadi kepada siswa.
                  </p>
                </div>
                <button
                  type="submit"
                  disabled={newStuBusy}
                  className="inline-flex min-h-[38px] items-center justify-center gap-1 rounded-md bg-ssci-rose px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-ssci-rose-hover disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <Plus className="h-3.5 w-3.5" />
                  {newStuBusy ? "Menyimpan…" : "Daftarkan"}
                </button>
              </div>
              {newStuFeedback && (
                <p
                  role={newStuFeedback.startsWith("Gagal") ? "alert" : "status"}
                  className={`rounded-md border px-3 py-2 text-xs font-semibold ${
                    newStuFeedback.startsWith("Gagal")
                      ? "border-ssci-danger-border bg-ssci-danger-soft text-ssci-danger"
                      : "border-ssci-success-border bg-ssci-success-soft text-ssci-success"
                  }`}
                >
                  {newStuFeedback}
                </p>
              )}
            </form>
          </div>

          {inspectedStudent && (
            <div className="rounded-xl border border-ssci-border bg-white p-5">
              <div className="flex items-baseline justify-between gap-2">
                <div>
                  <h2 className="font-display text-lg font-bold text-ssci-ink">
                    {inspectedStudent.name}
                  </h2>
                  <p className="mt-0.5 text-xs text-ssci-subtle">
                    Kelemahan tema taktik untuk bahan kelas berikutnya.
                  </p>
                </div>
                <span className="notation-chip">
                  ELO {inspectedStudent.puzzleRating}
                </span>
              </div>

              <div className="mt-3">
                <button
                  type="button"
                  disabled={reportBusy}
                  onClick={() => handleCopyParentReport(inspectedStudent.id)}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-ssci-border-strong bg-ssci-canvas px-3 py-2 text-xs font-semibold text-ssci-ink transition-colors hover:bg-ssci-subtle-bg disabled:opacity-50"
                >
                  {reportCopiedFor === inspectedStudent.id ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-700" />
                      Link Rapor Orang Tua Tersalin (Berlaku 30 Hari)!
                    </>
                  ) : (
                    <>
                      <Share2 className="h-3.5 w-3.5 text-ssci-rose-ink" />
                      Salin Link Rapor Orang Tua
                    </>
                  )}
                </button>
                {reportError && (
                  <p role="alert" className="mt-2 text-xs font-semibold text-ssci-danger">
                    {reportError}
                  </p>
                )}
                {reportManualUrl && (
                  <p className="mt-2 break-all rounded-md border border-ssci-border bg-white p-2 text-xs text-ssci-muted">
                    Salin manual tautan berikut: {reportManualUrl}
                  </p>
                )}
              </div>

              <div className="mt-4 divide-y divide-ssci-border">
                {weaknessRows.map((row) => {
                  const isWeak = row.acc !== null && row.acc < 60;
                  return (
                    <div key={row.theme} className="py-3 first:pt-1 last:pb-0">
                      <div className="flex items-center justify-between text-xs font-semibold text-ssci-ink">
                        <span className="inline-flex items-center gap-1.5">
                          {isWeak && (
                            <AlertTriangle className="h-3.5 w-3.5 text-ssci-rose-ink" />
                          )}
                          {PUZZLE_THEME_LABELS[row.theme].id}
                        </span>
                        <span
                          className={`font-mono tabular-nums ${
                            isWeak ? "text-ssci-rose-ink" : "text-ssci-success"
                          }`}
                        >
                          {row.acc !== null ? `${row.acc}%` : "Belum dicoba"}
                        </span>
                      </div>
                      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-ssci-subtle-bg">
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

              {/* PRD v3: Live Smart Learning Weakness Radar for Inspected Student */}
              {(() => {
                const radar = radarData.find(
                  (r) => r.studentId === inspectedStudent.id
                );
                return (
                  <div className="mt-5 border-t border-ssci-border pt-4">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-bold text-ssci-ink">
                        Radar Pembelajaran Pintar (Real-Time)
                      </p>
                      <button
                        type="button"
                        onClick={loadRadar}
                        disabled={loadingRadar}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-ssci-muted hover:text-ssci-ink"
                      >
                        <RefreshCw
                          className={`h-3 w-3 ${loadingRadar ? "animate-spin" : ""}`}
                        />
                        Segarkan
                      </button>
                    </div>
                    <p role="status" className="mt-2 text-xs text-ssci-muted">
                      {loadingRadar ? "Memuat radar…" : radarError ? "Radar belum tersedia. Pilih Segarkan untuk mencoba lagi." : !radar ? "Belum ada data radar untuk siswa ini." : null}
                    </p>
                    <div className="mt-2.5 grid grid-cols-3 gap-2 text-center">
                      <div className="rounded-lg bg-ssci-canvas p-2.5">
                        <p className="inline-flex items-center gap-1 text-xs font-semibold text-ssci-subtle">
                          <BarChart3 className="h-3 w-3 text-ssci-rose" />
                          Partai
                        </p>
                        <p className="mt-0.5 font-mono text-sm font-extrabold text-ssci-ink tabular-nums">
                          {radar?.avgGameAccuracy !== null &&
                          radar?.avgGameAccuracy !== undefined
                            ? `${radar.avgGameAccuracy}%`
                            : "—"}
                        </p>
                        <p className="text-xs text-ssci-subtle tabular-nums">
                          {radar?.gamesAnalyzed ?? 0} game · {radar?.retriesSolved ?? 0} fix
                        </p>
                      </div>
                      <div className="rounded-lg bg-ssci-rose-soft p-2.5">
                        <p className="inline-flex items-center gap-1 text-xs font-semibold text-ssci-rose-ink">
                          <Brain className="h-3 w-3" />
                          SRS Due
                        </p>
                        <p className="mt-0.5 font-mono text-sm font-extrabold text-ssci-rose tabular-nums">
                          {radar?.srsDueCount ?? 0}
                        </p>
                        <p className="text-xs text-ssci-subtle tabular-nums">
                          {radar?.srsMasteredCount ?? 0}/{radar?.srsTotalCount ?? 0}
                        </p>
                      </div>
                      <div className="rounded-lg bg-emerald-50 p-2.5">
                        <p className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-800">
                          <Compass className="h-3 w-3" />
                          Visi
                        </p>
                        <p className="mt-0.5 font-mono text-sm font-extrabold text-emerald-900 tabular-nums">
                          {radar?.visionCoordBest ?? 0}
                        </p>
                        <p className="text-xs text-emerald-800 tabular-nums">
                          SAN:{" "}
                          {radar?.visionSanAccuracy !== null &&
                          radar?.visionSanAccuracy !== undefined
                            ? `${radar.visionSanAccuracy}%`
                            : "—"}
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })()}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: ASSIGNMENTS */}
      {tab === "assignments" && (
        <div className="grid items-start gap-6 lg:grid-cols-[1.15fr_1fr]">
          <form
            onSubmit={handlePublishAssignment}
            className="space-y-4 rounded-xl border border-ssci-border bg-white p-5"
          >
            <h2 className="font-display text-lg font-bold text-ssci-ink">
              Buat PR / Tugas Mingguan
            </h2>

            <div>
              <label
                htmlFor="asg-title"
                className="mb-1 block text-xs font-semibold text-ssci-ink"
              >
                Judul PR / Tugas
              </label>
              <input
                id="asg-title"
                type="text"
                value={asgTitle}
                onChange={(e) => setAsgTitle(e.target.value)}
                className="w-full rounded-md border border-ssci-border-strong bg-white px-3 py-2 text-sm text-ssci-ink"
                required
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="asg-due"
                  className="mb-1 block text-xs font-semibold text-ssci-ink"
                >
                  Batas Waktu (Deadline)
                </label>
                <input
                  id="asg-due"
                  type="date"
                  value={asgDueDate}
                  onChange={(e) => setAsgDueDate(e.target.value)}
                  className="w-full rounded-md border border-ssci-border-strong bg-white px-3 py-2 text-sm text-ssci-ink"
                />
              </div>
              <div>
                <label
                  htmlFor="asg-count"
                  className="mb-1 block text-xs font-semibold text-ssci-ink"
                >
                  Target Jumlah Puzzle
                </label>
                <input
                  id="asg-count"
                  type="number"
                  min={0}
                  max={20}
                  value={asgPuzzleCount}
                  onChange={(e) => setAsgPuzzleCount(Number(e.target.value))}
                  className="w-full rounded-md border border-ssci-border-strong bg-white px-3 py-2 text-sm text-ssci-ink tabular-nums"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="asg-lesson"
                className="mb-1 block text-xs font-semibold text-ssci-ink"
              >
                Materi Interaktif Wajib
              </label>
              <select
                id="asg-lesson"
                value={asgLessonId}
                onChange={(e) => setAsgLessonId(e.target.value)}
                className="w-full rounded-md border border-ssci-border-strong bg-white px-3 py-2 text-sm text-ssci-ink"
              >
                <option value="">(Tanpa Materi)</option>
                {lessons.map((l) => (
                  <option key={l.id} value={l.id}>
                    [{l.track}] {l.title}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="asg-theme"
                  className="mb-1 block text-xs font-semibold text-ssci-ink"
                >
                  Tema Puzzle Taktik
                </label>
                <select
                  id="asg-theme"
                  value={asgTheme}
                  onChange={(e) => setAsgTheme(e.target.value as PuzzleTheme)}
                  className="w-full rounded-md border border-ssci-border-strong bg-white px-3 py-2 text-sm text-ssci-ink"
                >
                  {(Object.keys(PUZZLE_THEME_LABELS) as PuzzleTheme[]).map((t) => (
                    <option key={t} value={t}>
                      {PUZZLE_THEME_LABELS[t].id} ({PUZZLE_THEME_LABELS[t].en})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="asg-drill"
                  className="mb-1 block text-xs font-semibold text-ssci-ink"
                >
                  Drill vs Bot (Opsional)
                </label>
                <select
                  id="asg-drill"
                  value={asgDrillId}
                  onChange={(e) => setAsgDrillId(e.target.value)}
                  className="w-full rounded-md border border-ssci-border-strong bg-white px-3 py-2 text-sm text-ssci-ink"
                >
                  <option value="">(Tanpa Drill)</option>
                  {drills.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* PRD v3: PR Pintar (Smart Assignment Targets) */}
            <div className="rounded-lg border border-ssci-border bg-ssci-canvas p-3.5">
              <p className="text-xs font-bold text-ssci-ink">
                Target PR Pintar (Opsional — isi 0 jika tidak wajib)
              </p>
              <div className="mt-2.5 grid gap-3 sm:grid-cols-3">
                <label
                  htmlFor="asg-srs-count"
                  className="block text-xs font-semibold text-ssci-muted"
                >
                  Kartu Bank Ulang (SRS)
                  <input
                    id="asg-srs-count"
                    type="number"
                    min={0}
                    max={20}
                    value={asgSrsCount}
                    onChange={(e) => setAsgSrsCount(Number(e.target.value))}
                    className="mt-1 w-full rounded-md border border-ssci-border-strong bg-white px-2.5 py-1.5 text-xs text-ssci-ink tabular-nums"
                  />
                </label>
                <label
                  htmlFor="asg-retry-target"
                  className="block text-xs font-semibold text-ssci-muted"
                >
                  Perbaikan Blunder (Retry)
                  <input
                    id="asg-retry-target"
                    type="number"
                    min={0}
                    max={10}
                    value={asgRetryTarget}
                    onChange={(e) => setAsgRetryTarget(Number(e.target.value))}
                    className="mt-1 w-full rounded-md border border-ssci-border-strong bg-white px-2.5 py-1.5 text-xs text-ssci-ink tabular-nums"
                  />
                </label>
                <label
                  htmlFor="asg-vision-min"
                  className="block text-xs font-semibold text-ssci-muted"
                >
                  Skor Min. Visi Papan
                  <input
                    id="asg-vision-min"
                    type="number"
                    min={0}
                    max={60}
                    value={asgVisionMin}
                    onChange={(e) => setAsgVisionMin(Number(e.target.value))}
                    className="mt-1 w-full rounded-md border border-ssci-border-strong bg-white px-2.5 py-1.5 text-xs text-ssci-ink tabular-nums"
                  />
                </label>
              </div>
            </div>

            {asgToast && (
              <div
                role="status"
                className="flex items-center gap-2 rounded-md border border-ssci-success-border bg-ssci-success-soft px-3.5 py-2.5 text-xs font-semibold text-ssci-success"
              >
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                {asgToast}
              </div>
            )}

            <Button type="submit" className="w-full">
              Kirim PR ke Kelas Sekarang
            </Button>
          </form>

          <div className="rounded-xl border border-ssci-border bg-white p-5">
            <h2 className="font-display text-lg font-bold text-ssci-ink">
              Daftar PR aktif di kelas ini
            </h2>
            <div className="mt-3 divide-y divide-ssci-border">
              {assignments
                .filter((a) => a.classId === selectedClassId)
                .map((asg) => {
                  const doneCount = classStudents.filter(
                    (s) => s.assignmentProgress[asg.id]?.completed
                  ).length;
                  return (
                    <div key={asg.id} className="py-3.5 first:pt-1 last:pb-0">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-bold text-ssci-ink">
                          {asg.title}
                        </p>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <span className="notation-chip">
                            {doneCount}/{classStudents.length} tuntas
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setPendingDeleteAsg({
                                id: asg.id,
                                title: asg.title,
                              })
                            }
                            aria-label={`Hapus PR ${asg.title}`}
                            title="Hapus PR"
                            className="rounded-md p-1.5 text-ssci-danger hover:bg-ssci-danger-soft"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                      <p className="mt-1 text-xs text-ssci-subtle tabular-nums">
                        Tenggat: {formatTanggalId(asg.dueDate)} · Bonus +{asg.xpBonus} XP
                      </p>
                    </div>
                  );
                })}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: CURRICULUM EDITOR */}
      {tab === "editor" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-ssci-border bg-white px-4 py-3">
            <p className="text-sm font-bold text-ssci-ink">
              Mode Editor Kurikulum
            </p>
            <div className="flex rounded-md border border-ssci-border-strong bg-ssci-bg p-0.5">
              <button
                type="button"
                onClick={() => setEditorKind("lesson")}
                className={`rounded px-3 py-1.5 text-xs font-semibold ${
                  editorKind === "lesson"
                    ? "bg-ssci-rose text-white"
                    : "text-ssci-muted"
                }`}
              >
                Materi Interaktif Baru
              </button>
              <button
                type="button"
                onClick={() => setEditorKind("puzzle")}
                className={`rounded px-3 py-1.5 text-xs font-semibold ${
                  editorKind === "puzzle"
                    ? "bg-ssci-rose text-white"
                    : "text-ssci-muted"
                }`}
              >
                Visual Puzzle Builder (Verifikasi 2 Lapis)
              </button>
            </div>
          </div>

          {editorKind === "puzzle" ? (
            <AdminPuzzleBuilder actorName={sessionUserName} />
          ) : (
            <div className="grid items-start gap-6 lg:grid-cols-[minmax(300px,460px)_1fr]">
              <div className="space-y-3">
                <ChessBoard
                  fen={edBoardFen}
                  boardTheme={boardTheme}
                  interactive={true}
                  onMove={handleEditorBoardMove}
                  sizeClass="w-full max-w-[460px]"
                />
                <div className="rounded-xl border border-ssci-border bg-white p-4 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-ssci-ink">
                      Langkah solusi terekam ({edRecordedMoves.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setEdBoardFen(edFenInput);
                        setEdRecordedMoves([]);
                      }}
                      className="font-semibold text-ssci-rose-ink hover:underline"
                    >
                      Reset Rekaman
                    </button>
                  </div>
                  <p className="mt-1.5 font-mono text-xs font-semibold text-ssci-ink">
                    {edRecordedMoves.length > 0
                      ? edRecordedMoves.join(" → ")
                      : "Gerakkan buah di papan untuk merekam langkah kunci."}
                  </p>
                </div>
              </div>

              <form
                onSubmit={handlePublishCurriculum}
                className="space-y-4 rounded-xl border border-ssci-border bg-white p-5"
              >
                <h2 className="font-display text-lg font-bold text-ssci-ink">
                  Buat Materi Interaktif Baru (FEN / PGN)
                </h2>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="ed-title"
                      className="mb-1 block text-xs font-semibold text-ssci-ink"
                    >
                      Judul Materi
                    </label>
                    <input
                      id="ed-title"
                      type="text"
                      value={edTitle}
                      onChange={(e) => setEdTitle(e.target.value)}
                      className="w-full rounded-md border border-ssci-border-strong bg-white px-3 py-2 text-sm text-ssci-ink"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="ed-track"
                      className="mb-1 block text-xs font-semibold text-ssci-ink"
                    >
                      Level Kurikulum
                    </label>
                    <select
                      id="ed-track"
                      value={edTrack}
                      onChange={(e) =>
                        setEdTrack(
                          e.target.value as
                            | "Pra-Pemula"
                            | "Pemula"
                            | "Taktik Dasar"
                        )
                      }
                      className="w-full rounded-md border border-ssci-border-strong bg-white px-3 py-2 text-sm text-ssci-ink"
                    >
                      <option value="Pra-Pemula">
                        00 Pra-Pemula (Dasar Papan)
                      </option>
                      <option value="Pemula">01 Basic (Pemula)</option>
                      <option value="Taktik Dasar">
                        02 Intermediate (Taktik &amp; Endgame)
                      </option>
                    </select>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="ed-fen"
                    className="mb-1 block text-xs font-semibold text-ssci-ink"
                  >
                    Posisi Awal (FEN)
                  </label>
                  <input
                    id="ed-fen"
                    type="text"
                    value={edFenInput}
                    onChange={(e) => handleLoadFen(e.target.value)}
                    className="w-full rounded-md border border-ssci-border-strong bg-white px-3 py-2 font-mono text-xs text-ssci-ink"
                  />
                </div>

                <div>
                  <label
                    htmlFor="ed-pgn"
                    className="mb-1 block text-xs font-semibold text-ssci-ink"
                  >
                    Import cepat dari PGN (mendukung header [FEN])
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="ed-pgn"
                      type="text"
                      value={edPgnInput}
                      onChange={(e) => setEdPgnInput(e.target.value)}
                      placeholder="1. e4 e5 2. Nf3 Nc6 3. Bc4"
                      className="flex-1 rounded-md border border-ssci-border-strong bg-white px-3 py-2 text-sm text-ssci-ink"
                    />
                    <button
                      type="button"
                      onClick={handleImportPgn}
                      className="rounded-md border border-ssci-border-strong bg-white px-3.5 py-2 text-xs font-semibold text-ssci-ink transition-colors hover:bg-ssci-subtle-bg"
                    >
                      Import PGN
                    </button>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="ed-instruction"
                    className="mb-1 block text-xs font-semibold text-ssci-ink"
                  >
                    Instruksi / Penjelasan Coach Pipo
                  </label>
                  <textarea
                    id="ed-instruction"
                    rows={2}
                    value={edInstruction}
                    onChange={(e) => setEdInstruction(e.target.value)}
                    className="w-full rounded-md border border-ssci-border-strong bg-white px-3 py-2 text-sm text-ssci-ink"
                  />
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="ed-hint"
                      className="mb-1 block text-xs font-semibold text-ssci-ink"
                    >
                      Teks Petunjuk (Hint)
                    </label>
                    <input
                      id="ed-hint"
                      type="text"
                      value={edHint}
                      onChange={(e) => setEdHint(e.target.value)}
                      className="w-full rounded-md border border-ssci-border-strong bg-white px-3 py-2 text-sm text-ssci-ink"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="ed-video-url"
                      className="mb-1 block text-xs font-semibold text-ssci-ink"
                    >
                      Link Video YouTube / Vimeo (Opsional, HTTPS)
                    </label>
                    <input
                      id="ed-video-url"
                      type="url"
                      value={edVideoUrl}
                      onChange={(e) => setEdVideoUrl(e.target.value)}
                      placeholder="https://www.youtube.com/watch?v=..."
                      className="w-full rounded-md border border-ssci-border-strong bg-white px-3 py-2 text-sm text-ssci-ink"
                    />
                  </div>
                </div>

                {edStatus && (
                  <p
                    role="status"
                    className="rounded-md border border-ssci-success-border bg-ssci-success-soft px-3.5 py-2 text-xs font-semibold text-ssci-success"
                  >
                    {edStatus}
                  </p>
                )}

                <Button type="submit" className="w-full">
                  Simpan Materi ke Portal Siswa
                </Button>
              </form>
            </div>
          )}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(pendingDeleteAsg)}
        title="Hapus PR Mingguan?"
        description={`PR "${pendingDeleteAsg?.title ?? ""}" akan dihapus dari daftar tugas aktif kelas ini.`}
        confirmLabel="Ya, Hapus PR"
        danger={true}
        onCancel={() => setPendingDeleteAsg(null)}
        onConfirm={() => {
          if (pendingDeleteAsg) {
            deleteAssignment(pendingDeleteAsg.id);
            setPendingDeleteAsg(null);
          }
        }}
      />
    </div>
  );
}
