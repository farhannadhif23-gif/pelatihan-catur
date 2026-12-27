"use client";

import React, { startTransition, useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import {
  Activity,
  BookOpen,
  CalendarCheck2,
  Check,
  CheckCircle2,
  Database,
  Download,
  KeyRound,
  Layers,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Target,
  Trash2,
  Upload,
  UserCheck,
  UserPlus,
  Users,
  UserX,
  X,
  Zap,
} from "lucide-react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Button } from "@/components/ui/Button";
import { paginateRows, pageCount, SEARCH_DEBOUNCE_MS } from "@/lib/table-page";

const loadAdminAttendanceSppView = () =>
  import("@/components/AdminAttendanceSppView").then((m) => ({
    default: m.AdminAttendanceSppView,
  }));

const AdminAttendanceSppView = dynamic(loadAdminAttendanceSppView, {
  loading: () => (
    <div className="rounded-xl border border-ssci-border bg-white p-6 text-sm text-ssci-muted">
      Memuat Absensi &amp; Kuota SPP…
    </div>
  ),
});

const loadAdminPuzzleBuilder = () =>
  import("@/components/AdminPuzzleBuilder").then((m) => ({
    default: m.AdminPuzzleBuilder,
  }));

const AdminPuzzleBuilder = dynamic(loadAdminPuzzleBuilder, {
  loading: () => (
    <div className="rounded-xl border border-ssci-border bg-white p-6 text-sm text-ssci-muted">
      Memuat editor Puzzle Builder...
    </div>
  ),
});
import type { AuthRole, SafeAccountInfo, SessionUser } from "@/lib/auth";
import { formatTanggalId } from "@/lib/format-tanggal";
import { sanitizeCsvCell, todayWibIso } from "@/lib/security";
import { useSsci, useSsciPuzzleAudit } from "@/lib/store";
import {
  getSsciTitle,
  type AiCacheStats,
  type AttendanceRecord,
  type StudentSppSummary,
  type TacticalPuzzle,
} from "@/types/ssci";

type AdminTab =
  | "overview"
  | "attendance"
  | "users"
  | "classes"
  | "puzzleBuilder"
  | "content"
  | "settings";

interface AdminDashboardProps {
  sessionUser: SessionUser;
  onOpenCoachLms: () => void;
}

export function AdminDashboard({
  sessionUser,
  onOpenCoachLms,
}: AdminDashboardProps) {
  const {
    students,
    classes,
    coaches,
    lessons,
    puzzles,
    archivedLessonIds,
    archivedPuzzleIds,
    assignments,
    globalAiDailyLimit,
    auditLogs,
    addStudent,
    deleteStudentByUsername,
    moveStudentClass,
    createClassRoom,
    updateClassRoom,
    deleteClassRoom,
    createCoach,
    updateCoach,
    deleteCoach,
    deleteLesson,
    deletePuzzle,
    deleteAssignment,
    auditAllPuzzles,
    setGlobalAiQuota,
    resetWeeklyLeaderboard,
    addAuditLog,
    restoreSchoolBackup,
    resetDemoData,
  } = useSsci();

  const [tab, setTab] = useState<AdminTab>("overview");
  const [puzzleDraftDirty, setPuzzleDraftDirty] = useState(false);
  const [editingPuzzle, setEditingPuzzle] = useState<TacticalPuzzle | null>(
    null
  );
  const [puzzleSearch, setPuzzleSearch] = useState("");
  const [puzzleStatusFilter, setPuzzleStatusFilter] = useState<
    "all" | "published" | "draft" | "needs_review"
  >("all");
  const [confirmState, setConfirmState] = useState<{
    title: string;
    description: string;
    confirmLabel: string;
    tone?: "danger" | "primary";
    onConfirm: () => void | Promise<void>;
  } | null>(null);
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!puzzleDraftDirty) return;
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault();
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [puzzleDraftDirty]);

  function changeAdminTab(next: AdminTab) {
    if (tab === "puzzleBuilder" && next !== tab && puzzleDraftDirty) {
      setConfirmState({
        title: "Tinggalkan editor puzzle?",
        description: "Perubahan di editor belum dikirim untuk disimpan.",
        confirmLabel: "Tinggalkan Editor",
        onConfirm: () => {
          setPuzzleDraftDirty(false);
          setEditingPuzzle(null);
          startTransition(() => setTab(next));
        },
      });
      return;
    }
    startTransition(() => setTab(next));
  }
  const [accounts, setAccounts] = useState<SafeAccountInfo[]>([]);
  const [loadingAccounts, setLoadingAccounts] = useState(true);
  const [aiCacheStats, setAiCacheStats] = useState<AiCacheStats | null>(null);
  const [todayAttRecords, setTodayAttRecords] = useState<AttendanceRecord[]>([]);
  const [sppSummaries, setSppSummaries] = useState<
    Record<string, StudentSppSummary>
  >({});
  const [clearingCache, setClearingCache] = useState(false);
  const [statusBanner, setStatusBanner] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  // User filter & creation state
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [accountPage, setAccountPage] = useState(1);
  const [placementPage, setPlacementPage] = useState(1);
  const { puzzleAudit } = useSsciPuzzleAudit();
  const [roleFilter, setRoleFilter] = useState<"all" | AuthRole>("all");
  const [newRole, setNewRole] = useState<AuthRole>("student");
  const [newName, setNewName] = useState("");
  const [newUsername, setNewUsername] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newAge, setNewAge] = useState("9");
  const [newClassId, setNewClassId] = useState(classes[0]?.id ?? "");

  // Bulk CSV import state
  const [showCsvImport, setShowCsvImport] = useState(false);
  const [csvText, setCsvText] = useState("");
  const [csvClassId, setCsvClassId] = useState(classes[0]?.id ?? "");

  // Inline reset password state
  const [resetTarget, setResetTarget] = useState<string | null>(null);
  const [resetPasswordVal, setResetPasswordVal] = useState("");

  // New class form
  const [clsName, setClsName] = useState("");
  const [clsSchedule, setClsSchedule] = useState("Sabtu, 13:00 – 14:30 WIB");
  const [clsLevel, setClsLevel] = useState("01 Basic (Pemula)");
  const [clsCoach, setClsCoach] = useState(coaches[0]?.name ?? "Admin SSCI");

  // Inline edit class state
  const [editingClassId, setEditingClassId] = useState<string | null>(null);
  const [editClsName, setEditClsName] = useState("");
  const [editClsSchedule, setEditClsSchedule] = useState("");
  const [editClsLevel, setEditClsLevel] = useState("01 Basic (Pemula)");
  const [editClsCoach, setEditClsCoach] = useState("");

  // New coach form
  const [newCoachName, setNewCoachName] = useState("");
  const [newCoachTitle, setNewCoachTitle] = useState("Pelatih Catur SSCI");
  const [newCoachSpecialty, setNewCoachSpecialty] = useState("01 Basic & 02 Intermediate");
  const [newCoachPhone, setNewCoachPhone] = useState("");

  // Inline edit coach state
  const [editingCoachId, setEditingCoachId] = useState<string | null>(null);
  const [editCoachName, setEditCoachName] = useState("");
  const [editCoachTitle, setEditCoachTitle] = useState("");
  const [editCoachSpecialty, setEditCoachSpecialty] = useState("");
  const [editCoachPhone, setEditCoachPhone] = useState("");

  const showNotice = useCallback((type: "ok" | "err", text: string) => {
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    setStatusBanner({ type, text });
    noticeTimerRef.current = setTimeout(() => setStatusBanner(null), 5000);
  }, []);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    };
  }, []);

  const fetchAccounts = useCallback(async () => {
    setLoadingAccounts(true);
    try {
      const res = await fetch("/api/auth/users", { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as { users: SafeAccountInfo[] };
        setAccounts(data.users ?? []);
      }
    } finally {
      setLoadingAccounts(false);
    }
  }, []);

  const fetchAiCacheStats = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/ai-cache", { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as AiCacheStats;
        setAiCacheStats(data);
      }
    } catch {
      // ignore
    }
  }, []);

  const fetchTodayAttendanceOverview = useCallback(async () => {
    try {
      const today = todayWibIso();
      const res = await fetch(
        `/api/attendance?date=${encodeURIComponent(today)}`,
        { cache: "no-store" }
      );
      if (res.ok) {
        const data = (await res.json()) as {
          records?: AttendanceRecord[];
          summaries?: Record<string, StudentSppSummary>;
        };
        setTodayAttRecords(data.records ?? []);
        if (data.summaries) setSppSummaries(data.summaries);
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    fetchAccounts();
    fetchTodayAttendanceOverview();
  }, [fetchAccounts, fetchTodayAttendanceOverview]);

  useEffect(() => {
    if (tab === "settings" && !aiCacheStats) {
      void fetchAiCacheStats();
    }
  }, [tab, aiCacheStats, fetchAiCacheStats]);

  const coachOptions = useMemo(() => {
    const set = new Set<string>();
    for (const c of coaches) {
      if (c.name.trim()) set.add(c.name.trim());
    }
    for (const a of accounts) {
      if (a.role === "admin" && a.name.trim()) set.add(a.name.trim());
    }
    const list = Array.from(set);
    return list.length > 0 ? list : ["Admin SSCI"];
  }, [coaches, accounts]);

  useEffect(() => {
    if (coachOptions.length > 0 && !coachOptions.includes(clsCoach)) {
      setClsCoach(coachOptions[0]);
    }
  }, [coachOptions, clsCoach]);

  useEffect(() => {
    const id = window.setTimeout(() => setDebouncedSearch(searchQuery), SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(id);
  }, [searchQuery]);

  const filteredAccounts = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return accounts.filter((acc) => {
      if (roleFilter !== "all" && acc.role !== roleFilter) return false;
      if (!q) return true;
      return (
        acc.name.toLowerCase().includes(q) ||
        acc.username.toLowerCase().includes(q)
      );
    });
  }, [accounts, debouncedSearch, roleFilter]);

  const pagedAccounts = useMemo(
    () => paginateRows(filteredAccounts, accountPage),
    [filteredAccounts, accountPage]
  );
  const pagedStudents = useMemo(
    () => paginateRows(students, placementPage),
    [students, placementPage]
  );

  useEffect(() => {
    setAccountPage(1);
  }, [debouncedSearch, roleFilter]);

  const totalAiUsedToday = useMemo(
    () => students.reduce((acc, s) => acc + s.aiCoachQuotaUsedToday, 0),
    [students]
  );

  const { activeStudentsCount, activeCoachesCount } = useMemo(() => {
    let stuCount = 0;
    let coachCount = 0;
    for (const a of accounts) {
      if (!a.isActive) continue;
      if (a.role === "student") stuCount += 1;
      else if (a.role === "admin") coachCount += 1;
    }
    return { activeStudentsCount: stuCount, activeCoachesCount: coachCount };
  }, [accounts]);

  function toAutoSsciEmail(fullName: string): string {
    const parts = fullName
      .trim()
      .replace(/[^a-zA-Z0-9\s]/g, "")
      .split(/\s+/)
      .filter(Boolean);
    const local = (parts.slice(0, 2).join("") || "siswa").toLowerCase().slice(0, 40);
    return `${local.length >= 3 ? local : `${local}01`}@ssci.id`;
  }

  async function handleCreateAccount(e: React.FormEvent) {
    e.preventDefault();
    const cleanName = newName.trim();
    if (!cleanName) return;
    const rawUname = newUsername.trim();
    const autoUname = rawUname
      ? rawUname.includes("@")
        ? rawUname.toLowerCase()
        : `${rawUname.toLowerCase()}@ssci.id`
      : toAutoSsciEmail(cleanName);
    const studentId = newRole === "student" ? `stu-${crypto.randomUUID()}` : undefined;

    const res = await fetch("/api/auth/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "create",
        name: cleanName,
        username: autoUname,
        password: newPassword,
        role: newRole,
        studentId,
        age: Number(newAge) || 9,
        classId: newClassId || classes[0].id,
      }),
    });
    const data = (await res.json()) as {
      ok?: boolean;
      error?: string;
      user?: SafeAccountInfo;
    };
    if (!res.ok || !data.ok) {
      showNotice("err", data.error ?? "Gagal membuat akun baru.");
      return;
    }

    if (newRole === "student") {
      addStudent(
        cleanName,
        autoUname,
        Number(newAge) || 9,
        newClassId || classes[0].id,
        studentId
      );
    }

    addAuditLog(
      sessionUser.name,
      "Buat Akun",
      `Menambahkan akun ${newRole} @${autoUname} (${cleanName}).`
    );
    showNotice(
      "ok",
      `Akun @${autoUname} (${newRole}) berhasil dibuat dan langsung aktif untuk login!`
    );
    setNewName("");
    setNewUsername("");
    setNewPassword("");
    await fetchAccounts();
  }

  async function handleBulkImportCsv() {
    const lines = csvText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) return;

    const items = lines.map((line, idx) => {
      const cols = line.split(",").map((s) => s.trim());
      const name = cols[0] || `Siswa ${idx + 1}`;
      // Supports either: "Nama,Akun@ssci.id,Password" OR "Nama,Usia,Password"
      const secondIsEmail = Boolean(cols[1]?.includes("@"));
      const uname = secondIsEmail
        ? cols[1].toLowerCase()
        : toAutoSsciEmail(name);
      const age = secondIsEmail ? 9 : Number(cols[1]) || 9;
      const rawPass = cols[2];
      return {
        name,
        username: uname,
        password: rawPass ?? "",
        role: "student" as const,
        studentId: `stu-${crypto.randomUUID()}`,
        age,
      };
    });

    const res = await fetch("/api/auth/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "bulk_create",
        items: items.map(({ name, username, password, role, studentId, age }) => ({
          name,
          username,
          password,
          role,
          studentId,
          age,
          classId: csvClassId || classes[0].id,
        })),
      }),
    });
    const data = (await res.json()) as {
      ok?: boolean;
      partial?: boolean;
      created?: SafeAccountInfo[];
      errors?: string[];
      error?: string;
    };

    if (!res.ok && (!data.created || data.created.length === 0)) {
      showNotice(
        "err",
        data.errors?.length
          ? `Import gagal: ${data.errors.slice(0, 2).join(" | ")}`
          : data.error ?? "Import massal gagal."
      );
      return;
    }

    const createdList = data.created ?? [];
    if (!data.partial) setCsvText("");
    for (const acc of createdList) {
      const match = items.find((i) => i.username === acc.username);
      addStudent(
        acc.name,
        acc.username,
        match?.age ?? 9,
        csvClassId || classes[0].id,
        acc.studentId
      );
    }

    addAuditLog(
      sessionUser.name,
      "Import CSV Massal",
      `Berhasil mendaftarkan ${createdList.length} akun siswa baru.`
    );
    showNotice(
      "ok",
      `Import selesai: ${createdList.length} akun berhasil dibuat${
        data.errors?.length ? `, ${data.errors.length} dilewati (${data.errors[0]})` : "."
      }`
    );
    setShowCsvImport(false);
    await fetchAccounts();
  }

  async function handleToggleActive(acc: SafeAccountInfo) {
    const res = await fetch("/api/auth/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "toggle_active",
        username: acc.username,
        isActive: !acc.isActive,
      }),
    });
    const data = (await res.json()) as { ok?: boolean; error?: string };
    if (!res.ok || !data.ok) {
      showNotice("err", data.error ?? "Gagal mengubah status akun.");
      return;
    }
    addAuditLog(
      sessionUser.name,
      acc.isActive ? "Nonaktifkan Akun" : "Aktifkan Akun",
      `Akun @${acc.username} diubah menjadi ${
        acc.isActive ? "Nonaktif" : "Aktif"
      }.`
    );
    showNotice(
      "ok",
      `Status @${acc.username} sekarang ${!acc.isActive ? "Aktif" : "Nonaktif"}.`
    );
    await fetchAccounts();
  }

  async function handleResetPassword(username: string) {
    const res = await fetch("/api/auth/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "reset_password",
        username,
        password: resetPasswordVal,
      }),
    });
    const data = (await res.json()) as { ok?: boolean; error?: string };
    if (!res.ok || !data.ok) {
      showNotice("err", data.error ?? "Gagal mereset password.");
      return;
    }
    addAuditLog(
      sessionUser.name,
      "Reset Password",
      `Password akun @${username} direset oleh Admin.`
    );
    showNotice(
      "ok",
      `Password @${username} berhasil diubah.`
    );
    setResetPasswordVal("");
    setResetTarget(null);
  }

  async function handleDeleteAccount(acc: SafeAccountInfo) {
    const res = await fetch("/api/auth/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "delete",
        username: acc.username,
      }),
    });
    const data = (await res.json()) as { ok?: boolean; error?: string };
    if (!res.ok || !data.ok) {
      showNotice("err", data.error ?? "Gagal menghapus akun.");
      return;
    }
    if (acc.role === "student") {
      deleteStudentByUsername(acc.username);
    }
    addAuditLog(
      sessionUser.name,
      "Hapus Akun",
      `Menghapus akun @${acc.username} (${acc.name}).`
    );
    showNotice("ok", `Akun @${acc.username} berhasil dihapus permanen.`);
    await fetchAccounts();
  }

  const filteredPuzzles = useMemo(() => {
    const q = puzzleSearch.trim().toLowerCase();
    return puzzles.filter((p) => {
      const st = p.status ?? "published";
      if (puzzleStatusFilter !== "all" && st !== puzzleStatusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.theme.toLowerCase().includes(q) ||
        p.source.toLowerCase().includes(q)
      );
    });
  }, [puzzles, puzzleSearch, puzzleStatusFilter]);

  function exportAllStudentsCsv() {
    const header =
      "Nama,Username,Usia,Kelas,XP_Total,XP_Mingguan,Streak,Rating_Taktik,Lesson_Selesai,Puzzle_Selesai";
    const rows = students.map((s) => {
      const cls = classes.find((c) => c.id === s.classId)?.name ?? s.classId;
      return [
        s.name,
        s.username,
        s.age,
        cls,
        s.xp,
        s.weeklyXp,
        s.streak,
        s.puzzleRating,
        Object.keys(s.completedLessons).length,
        s.solvedPuzzleIds.length,
      ]
        .map(sanitizeCsvCell)
        .join(",");
    });
    const blob = new Blob([[header, ...rows].join("\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ssci-laporan-seluruh-siswa-${new Date()
      .toISOString()
      .slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    addAuditLog(
      sessionUser.name,
      "Export CSV",
      `Mengunduh laporan CSV seluruh siswa (${students.length} data).`
    );
  }

  function exportSchoolBackupJson() {
    const payload = {
      version: 4,
      exportedAt: new Date().toISOString(),
      exportedBy: sessionUser.username,
      accounts,
      classes,
      students,
      lessons,
      puzzles,
      archivedLessonIds,
      archivedPuzzleIds,
      assignments,
      globalAiDailyLimit,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ssci-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    addAuditLog(
      sessionUser.name,
      "Backup JSON",
      `Mengunduh backup lengkap sekolah (${students.length} siswa, ${lessons.length} materi, ${puzzles.length} puzzle).`
    );
  }

  function handleRestoreBackupFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result ?? "{}")) as Record<
          string,
          unknown
        >;
        setConfirmState({
          title: "Pulihkan Backup Sekolah?",
          description: `Memulihkan data dari "${file.name}" akan menggantikan daftar kelas, siswa, materi, puzzle, dan PR aktif saat ini.`,
          confirmLabel: "Ya, Pulihkan Backup",
          tone: "danger",
          onConfirm: () => {
            const res = restoreSchoolBackup(parsed);
            if (res.ok) {
              addAuditLog(
                sessionUser.name,
                "Restore Backup JSON",
                `Memulihkan data sekolah dari file ${file.name}.`
              );
              showNotice("ok", res.message);
            } else {
              showNotice("err", res.message);
            }
          },
        });
      } catch {
        showNotice("err", "File JSON backup rusak atau format tidak dikenali.");
      }
    };
    reader.readAsText(file);
  }

  const tabs: { id: AdminTab; label: string; icon: React.ReactNode }[] = [
    { id: "overview", label: "Ringkasan", icon: <Activity className="h-4 w-4" /> },
    {
      id: "attendance",
      label: "Absensi & SPP",
      icon: <CalendarCheck2 className="h-4 w-4" />,
    },
    { id: "users", label: "Manajemen Akun", icon: <Users className="h-4 w-4" /> },
    { id: "classes", label: "Kelas & Pelatih", icon: <Layers className="h-4 w-4" /> },
    { id: "puzzleBuilder", label: "Puzzle Builder", icon: <Target className="h-4 w-4" /> },
    { id: "content", label: "Kurikulum & PR", icon: <BookOpen className="h-4 w-4" /> },
    { id: "settings", label: "Pengaturan & Log", icon: <Settings className="h-4 w-4" /> },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 border-b border-ssci-border pb-5 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-ssci-ink sm:text-3xl">
            Panel Admin Sekolah SSCI
          </h1>
          <p className="mt-1 text-sm text-ssci-muted">
            Kelola akun siswa, kelas dan profil pelatih, kurikulum, kuota AI Coach, serta cadangan data ({sessionUser.name}).
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenCoachLms}
          className="inline-flex min-h-[40px] items-center gap-2 rounded-md border border-ssci-border-strong bg-white px-4 py-2 text-xs font-semibold text-ssci-ink transition-colors hover:bg-ssci-subtle-bg"
        >
          <BookOpen className="h-4 w-4" />
          Buka Coach LMS &amp; Editor Papan
        </button>
      </div>

      {/* Tab Bar */}
      <div className="flex flex-wrap gap-1.5">
        {tabs.map((t) => {
          const preloadTabChunk =
            t.id === "attendance"
              ? () => void loadAdminAttendanceSppView()
              : t.id === "puzzleBuilder"
              ? () => void loadAdminPuzzleBuilder()
              : undefined;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => changeAdminTab(t.id)}
              aria-pressed={tab === t.id}
              onPointerDown={preloadTabChunk}
              onMouseEnter={preloadTabChunk}
              onFocus={preloadTabChunk}
              className={`inline-flex min-h-[38px] items-center gap-2 rounded-md border px-3.5 py-2 text-xs font-semibold transition-colors ${
                tab === t.id
                  ? "border-ssci-rose bg-ssci-rose text-white"
                  : "border-ssci-border-strong bg-white text-ssci-muted hover:bg-ssci-subtle-bg hover:text-ssci-ink"
              }`}
            >
              {t.icon}
              {t.label}
            </button>
          );
        })}
      </div>

      {/* Global Feedback Banner */}
      {statusBanner && (
        <div
          role={statusBanner.type === "ok" ? "status" : "alert"}
          className={`flex items-center gap-2.5 rounded-md border px-4 py-3 text-xs font-semibold ${
            statusBanner.type === "ok"
              ? "border-ssci-success-border bg-ssci-success-soft text-ssci-success"
              : "border-ssci-danger-border bg-ssci-danger-soft text-ssci-danger"
          }`}
        >
          {statusBanner.type === "ok" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <ShieldAlert className="h-4 w-4 shrink-0" />
          )}
          <span>{statusBanner.text}</span>
        </div>
      )}

      {/* TAB 1: OVERVIEW */}
      {tab === "overview" && (
        <div className="space-y-6">
          <section
            aria-label="Ringkasan data sekolah"
            className="grid grid-cols-2 overflow-hidden rounded-xl border border-ssci-border bg-white sm:grid-cols-4"
          >
            <div className="border-b border-r border-ssci-border p-4 sm:border-b-0">
              <p className="text-xs text-ssci-subtle">Akun aktif</p>
              <p className="mt-1 font-display text-2xl font-extrabold text-ssci-ink tabular-nums">
                {activeStudentsCount}
              </p>
              <p className="mt-0.5 text-xs text-ssci-muted tabular-nums">
                Siswa · {activeCoachesCount} Pelatih · {accounts.length} total
              </p>
            </div>

            <div className="border-b border-ssci-border p-4 sm:border-b-0 sm:border-r">
              <p className="text-xs text-ssci-subtle">Kelas berjalan</p>
              <p className="mt-1 font-display text-2xl font-extrabold text-ssci-ink tabular-nums">
                {classes.length}
              </p>
              <p className="mt-0.5 text-xs text-ssci-muted tabular-nums">
                {assignments.length} paket PR aktif
              </p>
            </div>

            <div className="border-r border-ssci-border p-4">
              <p className="text-xs text-ssci-subtle">Bank konten SSCI</p>
              <p className="mt-1 font-display text-2xl font-extrabold text-ssci-ink tabular-nums">
                {lessons.length + puzzles.length}
              </p>
              <p className="mt-0.5 text-xs text-ssci-muted tabular-nums">
                {lessons.length} materi · {puzzles.length} puzzle
              </p>
            </div>

            <div className="p-4">
              <p className="text-xs text-ssci-subtle">Kuota AI hari ini</p>
              <p className="mt-1 font-display text-2xl font-extrabold text-ssci-ink tabular-nums">
                {totalAiUsedToday}
              </p>
              <p className="mt-0.5 text-xs text-ssci-muted tabular-nums">
                Batas per siswa: {globalAiDailyLimit}x/hari
              </p>
            </div>
          </section>

          <div className="grid items-start gap-6 lg:grid-cols-[1.3fr_1fr]">
            {/* Class summary table */}
            <div className="rounded-xl border border-ssci-border bg-white p-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-base font-bold text-ssci-ink">
                  Ringkasan performa per kelas
                </h2>
                <button
                  type="button"
                  onClick={exportAllStudentsCsv}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-md border border-ssci-border-strong bg-white px-3 py-1.5 text-xs font-semibold text-ssci-ink transition-colors hover:bg-ssci-subtle-bg"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export CSV
                </button>
              </div>

              <div className="mt-3 divide-y divide-ssci-border">
                {classes.map((cls) => {
                  const members = students.filter((s) => s.classId === cls.id);
                  const avgRating =
                    members.length > 0
                      ? Math.round(
                          members.reduce((a, b) => a + b.puzzleRating, 0) /
                            members.length
                        )
                      : 0;
                  const totalWeeklyXp = members.reduce(
                    (a, b) => a + b.weeklyXp,
                    0
                  );

                  return (
                    <div
                      key={cls.id}
                      className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-1 last:pb-0"
                    >
                      <div>
                        <p className="text-sm font-bold text-ssci-ink">
                          {cls.name}
                        </p>
                        <p className="text-xs text-ssci-subtle">
                          {cls.coachName} · {cls.schedule} · {cls.level}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 text-xs font-semibold tabular-nums">
                        <span className="notation-chip">
                          {members.length} siswa
                        </span>
                        <span className="notation-chip">
                          ELO {avgRating}
                        </span>
                        <span className="font-mono text-ssci-success">
                          {totalWeeklyXp} XP/mgg
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Latest Audit Logs */}
            <div className="rounded-xl border border-ssci-border bg-white p-5">
              <h2 className="font-display text-base font-bold text-ssci-ink">
                Log aktivitas terbaru
              </h2>
              <div className="mt-3 divide-y divide-ssci-border">
                {auditLogs.slice(0, 6).map((log) => (
                  <div key={log.id} className="py-2.5 first:pt-1 last:pb-0">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-ssci-rose-ink">
                        {log.action}
                      </span>
                      <span className="font-mono text-xs text-ssci-subtle tabular-nums">
                        {log.timestamp}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-ssci-ink">
                      {log.detail}
                    </p>
                    <p className="mt-0.5 text-xs text-ssci-subtle">
                      Oleh: {log.actor}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Today Online Attendance & SPP Alert Summary (Admin & Owner) */}
          <div className="rounded-xl border border-ssci-border bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-bold text-ssci-ink">
                  Kehadiran Kelas Online Hari Ini ({todayWibIso()}) &amp; Kuota SPP
                </h2>
                <p className="mt-0.5 text-xs text-ssci-subtle">
                  Ringkasan cepat untuk Owner: siswa berangkat hari ini, pengajar bertugas, dan pengingat SPP habis.
                </p>
              </div>
              <Button onClick={() => setTab("attendance")}>
                <CalendarCheck2 className="h-3.5 w-3.5" />
                Buka Absensi &amp; SPP
              </Button>
            </div>

            {(() => {
              const presentNames = todayAttRecords
                .filter((r) => r.status === "present")
                .map((r) => students.find((s) => s.id === r.studentId)?.name ?? r.studentId);
              const instructors = Array.from(
                new Set(
                  todayAttRecords
                    .map((r) => r.instructorName)
                    .filter((n) => Boolean(n && n.trim()))
                )
              );
              const lowSppCount = students.filter(
                (s) => (sppSummaries[s.id]?.remainingSessions ?? 0) <= 1
              ).length;

              return (
                <div className="mt-3 grid gap-3 sm:grid-cols-3">
                  <div className="rounded-lg bg-ssci-success-soft p-3 text-xs">
                    <p className="font-semibold text-ssci-success">Berangkat Hari Ini</p>
                    <p className="mt-1 font-mono text-base font-extrabold text-ssci-ink tabular-nums">
                      {presentNames.length} siswa hadir
                    </p>
                    <p className="mt-0.5 truncate text-ssci-muted">
                      {presentNames.length > 0
                        ? presentNames.join(", ")
                        : "Belum ada absensi diinput hari ini."}
                    </p>
                  </div>
                  <div className="rounded-lg bg-ssci-canvas p-3 text-xs">
                    <p className="font-semibold text-ssci-muted">Pengajar Hari Ini (Internal)</p>
                    <p className="mt-1 text-sm font-bold text-ssci-ink">
                      {instructors.length > 0 ? instructors.join(", ") : "Belum tercatat"}
                    </p>
                    <p className="mt-0.5 text-ssci-subtle">Hanya terlihat oleh Admin &amp; Owner</p>
                  </div>
                  <div className="rounded-lg bg-ssci-rose-soft p-3 text-xs">
                    <p className="font-semibold text-ssci-rose-ink">SPP Sisa ≤ 1 Sesi</p>
                    <p className="mt-1 font-mono text-base font-extrabold text-ssci-danger tabular-nums">
                      {lowSppCount} siswa
                    </p>
                    <p className="mt-0.5 text-ssci-muted">
                      Klik Buka Absensi &amp; SPP untuk top-up +4 sesi
                    </p>
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* TAB: ABSENSI & SPP */}
      {tab === "attendance" && <AdminAttendanceSppView sessionUser={sessionUser} />}

      {/* TAB 2: USER ACCOUNT MANAGEMENT (REAL SERVER CRUD) */}
      {tab === "users" && (
        <div className="space-y-6">
          {/* Create Account Form + CSV Bulk Import */}
          <div className="rounded-xl border border-ssci-border bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-bold text-ssci-ink">
                  Tambah akun baru (Siswa / Pelatih / Admin)
                </h2>
                <p className="mt-0.5 text-xs text-ssci-subtle">
                  Akun tersimpan di server autentikasi portal.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCsvImport((v) => !v)}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-ssci-border-strong bg-white px-3.5 py-1.5 text-xs font-semibold text-ssci-ink transition-colors hover:bg-ssci-subtle-bg"
              >
                <Upload className="h-3.5 w-3.5" />
                {showCsvImport ? "Tutup Import CSV" : "Import Massal Siswa (CSV)"}
              </button>
            </div>

            {showCsvImport && (
              <div className="mt-4 space-y-3 rounded-lg border border-ssci-border bg-ssci-bg p-4">
                <label
                  htmlFor="admin-csv-bulk"
                  className="block text-xs font-semibold text-ssci-ink"
                >
                  Format per baris:{" "}
                  <code className="font-mono text-ssci-rose-ink">
                    Nama Lengkap,Usia,Password
                  </code>
                </label>
                <textarea
                  id="admin-csv-bulk"
                  rows={3}
                  autoComplete="off"
                  spellCheck={false}
                  value={csvText}
                  onChange={(e) => setCsvText(e.target.value)}
                  className="w-full rounded-md border border-ssci-border-strong bg-white p-3 font-mono text-xs text-ssci-ink"
                />
                <div className="flex flex-wrap items-center gap-3">
                  <select
                    aria-label="Pilih kelas untuk import CSV"
                    value={csvClassId}
                    onChange={(e) => setCsvClassId(e.target.value)}
                    className="rounded-md border border-ssci-border-strong bg-white px-3 py-2 text-xs font-semibold text-ssci-ink"
                  >
                    {classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        Masukkan ke: {c.name}
                      </option>
                    ))}
                  </select>
                  <Button onClick={handleBulkImportCsv}>
                    Proses Import Massal
                  </Button>
                </div>
              </div>
            )}

            <form
              onSubmit={handleCreateAccount}
              className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-6 lg:items-end"
            >
              <div>
                <label
                  htmlFor="admin-new-role"
                  className="mb-1 block text-xs font-semibold text-ssci-muted"
                >
                  Peran
                </label>
                <select
                  id="admin-new-role"
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as AuthRole)}
                  className="w-full rounded-md border border-ssci-border-strong bg-white px-3 py-2 text-sm text-ssci-ink"
                >
                  <option value="student">Siswa</option>
                  <option value="admin">Admin</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="admin-new-name"
                  className="mb-1 block text-xs font-semibold text-ssci-muted"
                >
                  Nama lengkap
                </label>
                <input
                  id="admin-new-name"
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Nama lengkap"
                  required
                  className="w-full rounded-md border border-ssci-border-strong bg-white px-3 py-2 text-sm text-ssci-ink"
                />
              </div>

              <div>
                <label
                  htmlFor="admin-new-username"
                  className="mb-1 block text-xs font-semibold text-ssci-muted"
                >
                  Username (opsional)
                </label>
                <input
                  id="admin-new-username"
                  type="text"
                  value={newUsername}
                  onChange={(e) => setNewUsername(e.target.value)}
                  placeholder="Otomatis dari nama"
                  className="w-full rounded-md border border-ssci-border-strong bg-white px-3 py-2 text-sm text-ssci-ink"
                />
              </div>

              <div>
                <label
                  htmlFor="admin-new-password"
                  className="mb-1 block text-xs font-semibold text-ssci-muted"
                >
                  Password awal
                </label>
                <input
                  id="admin-new-password"
                  type="password"
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Min 6 karakter"
                  required
                  className="w-full rounded-md border border-ssci-border-strong bg-white px-3 py-2 text-sm text-ssci-ink"
                />
              </div>

              {newRole === "student" ? (
                <div className="grid grid-cols-[1fr_76px] gap-2">
                  <div>
                    <label
                      htmlFor="admin-new-class"
                      className="mb-1 block text-xs font-semibold text-ssci-muted"
                    >
                      Kelas siswa
                    </label>
                    <select
                      id="admin-new-class"
                      value={newClassId}
                      onChange={(e) => setNewClassId(e.target.value)}
                      className="w-full rounded-md border border-ssci-border-strong bg-white px-2.5 py-2 text-sm text-ssci-ink"
                    >
                      {classes.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="admin-new-age"
                      className="mb-1 block text-xs font-semibold text-ssci-muted"
                    >
                      Usia
                    </label>
                    <input
                      id="admin-new-age"
                      type="number"
                      min={5}
                      max={18}
                      value={newAge}
                      onChange={(e) => setNewAge(e.target.value)}
                      className="w-full rounded-md border border-ssci-border-strong bg-white px-2 py-2 text-sm text-ssci-ink tabular-nums"
                    />
                  </div>
                </div>
              ) : (
                <div className="flex h-[38px] items-center rounded-md border border-dashed border-ssci-border-strong px-3 text-xs text-ssci-subtle">
                  Akses Staf SSCI
                </div>
              )}

              <Button type="submit">
                <UserPlus className="h-4 w-4" />
                Buat Akun
              </Button>
            </form>
          </div>

          {/* Accounts Table */}
          <div className="rounded-xl border border-ssci-border bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="relative min-w-[220px] max-w-sm flex-1">
                <label htmlFor="admin-account-search" className="sr-only">
                  Cari nama atau username akun
                </label>
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ssci-subtle" />
                <input
                  id="admin-account-search"
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari nama atau username..."
                  className="w-full rounded-md border border-ssci-border-strong bg-white py-2 pl-9 pr-3 text-sm text-ssci-ink"
                />
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {(["all", "student", "admin"] as const).map((rf) => (
                  <button
                    key={rf}
                    type="button"
                    onClick={() => setRoleFilter(rf)}
                    className={`rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors ${
                      roleFilter === rf
                        ? "border-ssci-rose bg-ssci-rose text-white"
                        : "border-ssci-border-strong bg-white text-ssci-muted hover:bg-ssci-subtle-bg"
                    }`}
                  >
                    {rf === "all"
                      ? `Semua (${accounts.length})`
                      : rf === "student"
                      ? "Siswa"
                      : "Admin"}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-4 overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead className="border-b border-ssci-border-strong bg-ssci-bg text-xs font-semibold text-ssci-muted">
                  <tr>
                    <th className="px-4 py-3">Nama &amp; Username</th>
                    <th className="px-3 py-3">Peran</th>
                    <th className="px-3 py-3">Status</th>
                    <th className="px-3 py-3">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ssci-border">
                  {loadingAccounts ? (
                    <tr>
                      <td colSpan={4} className="py-6 text-center text-xs text-ssci-subtle">
                        Memuat daftar akun...
                      </td>
                    </tr>
                  ) : (
                    pagedAccounts.map((acc) => {
                      const isSelf =
                        acc.username.toLowerCase() ===
                        sessionUser.username.toLowerCase();
                      return (
                        <tr key={acc.id} className="hover:bg-ssci-bg">
                          <td className="px-4 py-3">
                            <p className="font-bold text-ssci-ink">
                              {acc.name} {isSelf && "(Anda)"}
                            </p>
                            <p className="font-mono text-xs text-ssci-subtle">
                              @{acc.username} · dibuat {acc.createdAt}
                            </p>
                          </td>
                          <td className="px-3 py-3">
                            <span
                              className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                                acc.role === "admin"
                                  ? "border-ssci-ink bg-ssci-ink text-white"
                                  : "border-ssci-border bg-ssci-bg text-ssci-muted"
                              }`}
                            >
                              {acc.role === "admin" ? "Admin" : "Siswa"}
                            </span>
                          </td>
                          <td className="px-3 py-3">
                            <span
                              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                                acc.isActive
                                  ? "border-ssci-success-border bg-ssci-success-soft text-ssci-success"
                                  : "border-ssci-danger-border bg-ssci-danger-soft text-ssci-danger"
                              }`}
                            >
                              {acc.isActive ? "Aktif" : "Nonaktif"}
                            </span>
                          </td>
                          <td className="px-3 py-3">
                            {resetTarget === acc.username ? (
                              <div className="flex flex-wrap items-center gap-1.5">
                                <label
                                  htmlFor={`reset-pw-${acc.id}`}
                                  className="sr-only"
                                >
                                  Password baru untuk {acc.username}
                                </label>
                                <input
                                  id={`reset-pw-${acc.id}`}
                                  aria-label={`Password baru untuk ${acc.username}`}
                                  type="password"
                                  autoComplete="new-password"
                                  value={resetPasswordVal}
                                  onChange={(e) =>
                                    setResetPasswordVal(e.target.value)
                                  }
                                  className="w-28 rounded-md border border-ssci-border-strong bg-white px-2 py-1 text-xs"
                                  placeholder="Password baru"
                                />
                                <button
                                  type="button"
                                  onClick={() => handleResetPassword(acc.username)}
                                  className="rounded-md bg-ssci-rose px-2.5 py-1 text-xs font-semibold text-white"
                                >
                                  Simpan
                                </button>
                                <button
                                  type="button"
                                  onClick={() => { setResetPasswordVal(""); setResetTarget(null); }}
                                  className="text-xs font-semibold text-ssci-muted hover:underline"
                                >
                                  Batal
                                </button>
                              </div>
                            ) : (
                              <div className="flex flex-wrap items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setResetTarget(acc.username);
                                    setResetPasswordVal("");
                                  }}
                                  className="inline-flex items-center gap-1 rounded-md border border-ssci-border-strong bg-white px-2.5 py-1 text-xs font-semibold text-ssci-ink transition-colors hover:bg-ssci-subtle-bg"
                                >
                                  <KeyRound className="h-3 w-3" />
                                  Reset Sandi
                                </button>
                                {!isSelf && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => handleToggleActive(acc)}
                                      className="inline-flex items-center gap-1 rounded-md border border-ssci-border-strong bg-white px-2.5 py-1 text-xs font-semibold text-ssci-muted transition-colors hover:bg-ssci-subtle-bg"
                                    >
                                      {acc.isActive ? (
                                        <>
                                          <UserX className="h-3 w-3" />
                                          Nonaktifkan
                                        </>
                                      ) : (
                                        <>
                                          <UserCheck className="h-3 w-3" />
                                          Aktifkan
                                        </>
                                      )}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setConfirmState({
                                          title: "Hapus Akun Permanen?",
                                          description: `Akun @${acc.username} (${acc.name}) akan dihapus permanen dan tidak lagi bisa masuk ke portal.`,
                                          confirmLabel: "Ya, Hapus Akun",
                                          tone: "danger",
                                          onConfirm: () =>
                                            handleDeleteAccount(acc),
                                        })
                                      }
                                      className="inline-flex items-center gap-1 rounded-md border border-ssci-danger-border bg-ssci-danger-soft px-2.5 py-1 text-xs font-semibold text-ssci-danger transition-colors hover:bg-ssci-danger hover:text-white"
                                    >
                                      <Trash2 className="h-3 w-3" />
                                      Hapus
                                    </button>
                                  </>
                                )}
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
            {filteredAccounts.length > 0 && (
              <div className="mt-3 flex items-center justify-between text-xs text-ssci-muted">
                <span>
                  Halaman {accountPage} / {pageCount(filteredAccounts.length)}
                </span>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    disabled={accountPage <= 1}
                    onClick={() => setAccountPage((p) => Math.max(1, p - 1))}
                    className="rounded-md border border-ssci-border-strong px-2.5 py-1 font-semibold disabled:opacity-40"
                  >
                    Sebelumnya
                  </button>
                  <button
                    type="button"
                    disabled={accountPage >= pageCount(filteredAccounts.length)}
                    onClick={() => setAccountPage((p) => p + 1)}
                    className="rounded-md border border-ssci-border-strong px-2.5 py-1 font-semibold disabled:opacity-40"
                  >
                    Berikutnya
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: CLASSES & COACHES CUD + STUDENT ALLOCATION */}
      {tab === "classes" && (
        <div className="grid items-start gap-6 lg:grid-cols-[1fr_1.35fr]">
          <div className="space-y-5">
            {/* CREATE CLASS */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!clsName.trim()) return;
                const chosenCoach = coachOptions.includes(clsCoach)
                  ? clsCoach
                  : coachOptions[0] ?? "Admin SSCI";
                createClassRoom({
                  name: clsName.trim(),
                  schedule: clsSchedule.trim() || "Sabtu, Sesi 1",
                  level: clsLevel,
                  coachName: chosenCoach,
                });
                addAuditLog(
                  sessionUser.name,
                  "Buat Kelas",
                  `Membuat kelas baru "${clsName.trim()}" (${chosenCoach}).`
                );
                showNotice("ok", `Kelas "${clsName.trim()}" berhasil ditambahkan.`);
                setClsName("");
              }}
              className="space-y-4 rounded-xl border border-ssci-border bg-white p-5"
            >
              <h2 className="font-display text-base font-bold text-ssci-ink">
                Buat kelas baru
              </h2>

              <div>
                <label
                  htmlFor="admin-cls-name"
                  className="mb-1 block text-xs font-semibold text-ssci-ink"
                >
                  Nama Kelas
                </label>
                <input
                  id="admin-cls-name"
                  type="text"
                  value={clsName}
                  onChange={(e) => setClsName(e.target.value)}
                  placeholder="Contoh: Kelas Intermediate Minggu Sore"
                  required
                  className="w-full rounded-md border border-ssci-border-strong bg-white px-3 py-2 text-sm text-ssci-ink"
                />
              </div>

              <div>
                <label
                  htmlFor="admin-cls-schedule"
                  className="mb-1 block text-xs font-semibold text-ssci-ink"
                >
                  Jadwal Pertemuan Offline
                </label>
                <input
                  id="admin-cls-schedule"
                  type="text"
                  value={clsSchedule}
                  onChange={(e) => setClsSchedule(e.target.value)}
                  className="w-full rounded-md border border-ssci-border-strong bg-white px-3 py-2 text-sm text-ssci-ink"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="admin-cls-level"
                    className="mb-1 block text-xs font-semibold text-ssci-ink"
                  >
                    Level Program
                  </label>
                  <select
                    id="admin-cls-level"
                    value={clsLevel}
                    onChange={(e) => setClsLevel(e.target.value)}
                    className="w-full rounded-md border border-ssci-border-strong bg-white px-3 py-2 text-sm text-ssci-ink"
                  >
                    <option value="00 Pra-Pemula">00 Pra-Pemula</option>
                    <option value="01 Basic (Pemula)">01 Basic (Pemula)</option>
                    <option value="02 Intermediate (Taktik)">
                      02 Intermediate (Taktik &amp; Endgame)
                    </option>
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="admin-cls-coach"
                    className="mb-1 block text-xs font-semibold text-ssci-ink"
                  >
                    Pelatih Pengampu
                  </label>
                  <select
                    id="admin-cls-coach"
                    value={clsCoach}
                    onChange={(e) => setClsCoach(e.target.value)}
                    className="w-full rounded-md border border-ssci-border-strong bg-white px-3 py-2 text-sm text-ssci-ink"
                  >
                    {coachOptions.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <button
                type="submit"
                className="inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-md bg-ssci-rose py-2.5 text-sm font-semibold text-white transition-colors hover:bg-ssci-rose-hover"
              >
                <Plus className="h-4 w-4" />
                Tambahkan Kelas
              </button>
            </form>

            {/* CREATE COACH */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const cleanName = newCoachName.trim();
                if (!cleanName) return;
                const exists = coaches.some(
                  (c) => c.name.trim().toLowerCase() === cleanName.toLowerCase()
                );
                if (exists) {
                  showNotice(
                    "err",
                    `Pelatih "${cleanName}" sudah ada di daftar.`
                  );
                  return;
                }
                createCoach({
                  name: cleanName,
                  title: newCoachTitle.trim() || undefined,
                  specialty: newCoachSpecialty.trim() || undefined,
                  phone: newCoachPhone.trim() || undefined,
                });
                addAuditLog(
                  sessionUser.name,
                  "Tambah Pelatih",
                  `Menambahkan pelatih baru "${cleanName}".`
                );
                showNotice("ok", `Pelatih "${cleanName}" berhasil ditambahkan.`);
                setNewCoachName("");
                setNewCoachPhone("");
              }}
              className="space-y-4 rounded-xl border border-ssci-border bg-white p-5"
            >
              <h2 className="font-display text-base font-bold text-ssci-ink">
                Tambah pelatih baru
              </h2>

              <div>
                <label
                  htmlFor="admin-coach-name"
                  className="mb-1 block text-xs font-semibold text-ssci-ink"
                >
                  Nama Pelatih
                </label>
                <input
                  id="admin-coach-name"
                  type="text"
                  value={newCoachName}
                  onChange={(e) => setNewCoachName(e.target.value)}
                  placeholder="Contoh: Coach Dimas Pratama"
                  required
                  className="w-full rounded-md border border-ssci-border-strong bg-white px-3 py-2 text-sm text-ssci-ink"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="admin-coach-title"
                    className="mb-1 block text-xs font-semibold text-ssci-ink"
                  >
                    Gelar / Peran
                  </label>
                  <input
                    id="admin-coach-title"
                    type="text"
                    value={newCoachTitle}
                    onChange={(e) => setNewCoachTitle(e.target.value)}
                    placeholder="Contoh: Pelatih Utama / MN"
                    className="w-full rounded-md border border-ssci-border-strong bg-white px-3 py-2 text-sm text-ssci-ink"
                  />
                </div>
                <div>
                  <label
                    htmlFor="admin-coach-phone"
                    className="mb-1 block text-xs font-semibold text-ssci-ink"
                  >
                    Kontak / No. WA (Opsional)
                  </label>
                  <input
                    id="admin-coach-phone"
                    type="text"
                    value={newCoachPhone}
                    onChange={(e) => setNewCoachPhone(e.target.value)}
                    placeholder="Contoh: 0812-3456-7890"
                    className="w-full rounded-md border border-ssci-border-strong bg-white px-3 py-2 text-sm text-ssci-ink"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="admin-coach-specialty"
                  className="mb-1 block text-xs font-semibold text-ssci-ink"
                >
                  Fokus / Spesialisasi Kelas
                </label>
                <input
                  id="admin-coach-specialty"
                  type="text"
                  value={newCoachSpecialty}
                  onChange={(e) => setNewCoachSpecialty(e.target.value)}
                  placeholder="Contoh: 01 Basic & 02 Intermediate"
                  className="w-full rounded-md border border-ssci-border-strong bg-white px-3 py-2 text-sm text-ssci-ink"
                />
              </div>

              <button
                type="submit"
                className="inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-md bg-ssci-ink py-2.5 text-sm font-semibold text-white transition-colors hover:bg-ssci-ink-hover"
              >
                <UserPlus className="h-4 w-4" />
                Tambahkan Pelatih
              </button>
            </form>
          </div>

          <div className="space-y-4">
            {/* CLASS LIST WITH UPDATE & DELETE */}
            <div className="rounded-xl border border-ssci-border bg-white p-5">
              <h2 className="font-display text-base font-bold text-ssci-ink">
                Daftar kelas aktif ({classes.length})
              </h2>
              <div className="mt-3 divide-y divide-ssci-border">
                {classes.map((cls) => {
                  const isEditingCls = editingClassId === cls.id;
                  const classStudentCount = students.filter(
                    (s) => s.classId === cls.id
                  ).length;

                  if (isEditingCls) {
                    return (
                      <form
                        key={cls.id}
                        onSubmit={(e) => {
                          e.preventDefault();
                          const cleanName = editClsName.trim();
                          if (!cleanName) return;
                          updateClassRoom(cls.id, {
                            name: cleanName,
                            schedule: editClsSchedule.trim() || cls.schedule,
                            level: editClsLevel,
                            coachName: editClsCoach || cls.coachName,
                          });
                          addAuditLog(
                            sessionUser.name,
                            "Edit Kelas",
                            `Memperbarui kelas "${cls.name}" → "${cleanName}" (${editClsSchedule.trim()}, ${editClsLevel}, ${editClsCoach}).`
                          );
                          showNotice(
                            "ok",
                            `Perubahan kelas "${cleanName}" berhasil disimpan.`
                          );
                          setEditingClassId(null);
                        }}
                        className="space-y-3 rounded-lg bg-ssci-canvas p-3.5 my-2 border border-ssci-border"
                      >
                        <div className="grid gap-3 sm:grid-cols-2">
                          <div>
                            <label
                              htmlFor={`edit-cls-name-${cls.id}`}
                              className="mb-1 block text-xs font-semibold text-ssci-ink"
                            >
                              Nama Kelas
                            </label>
                            <input
                              id={`edit-cls-name-${cls.id}`}
                              type="text"
                              value={editClsName}
                              onChange={(e) => setEditClsName(e.target.value)}
                              required
                              className="w-full rounded-md border border-ssci-border-strong bg-white px-2.5 py-1.5 text-xs text-ssci-ink"
                            />
                          </div>
                          <div>
                            <label
                              htmlFor={`edit-cls-schedule-${cls.id}`}
                              className="mb-1 block text-xs font-semibold text-ssci-ink"
                            >
                              Jadwal Pertemuan
                            </label>
                            <input
                              id={`edit-cls-schedule-${cls.id}`}
                              type="text"
                              value={editClsSchedule}
                              onChange={(e) => setEditClsSchedule(e.target.value)}
                              required
                              className="w-full rounded-md border border-ssci-border-strong bg-white px-2.5 py-1.5 text-xs text-ssci-ink"
                            />
                          </div>
                          <div>
                            <label
                              htmlFor={`edit-cls-level-${cls.id}`}
                              className="mb-1 block text-xs font-semibold text-ssci-ink"
                            >
                              Level Program
                            </label>
                            <select
                              id={`edit-cls-level-${cls.id}`}
                              value={editClsLevel}
                              onChange={(e) => setEditClsLevel(e.target.value)}
                              className="w-full rounded-md border border-ssci-border-strong bg-white px-2.5 py-1.5 text-xs text-ssci-ink"
                            >
                              <option value="00 Pra-Pemula">00 Pra-Pemula</option>
                              <option value="01 Basic (Pemula)">
                                01 Basic (Pemula)
                              </option>
                              <option value="02 Intermediate (Taktik)">
                                02 Intermediate (Taktik &amp; Endgame)
                              </option>
                            </select>
                          </div>
                          <div>
                            <label
                              htmlFor={`edit-cls-coach-${cls.id}`}
                              className="mb-1 block text-xs font-semibold text-ssci-ink"
                            >
                              Pelatih Pengampu
                            </label>
                            <select
                              id={`edit-cls-coach-${cls.id}`}
                              value={editClsCoach}
                              onChange={(e) => setEditClsCoach(e.target.value)}
                              className="w-full rounded-md border border-ssci-border-strong bg-white px-2.5 py-1.5 text-xs text-ssci-ink"
                            >
                              {!coachOptions.includes(editClsCoach) &&
                                editClsCoach && (
                                  <option value={editClsCoach}>
                                    {editClsCoach}
                                  </option>
                                )}
                              {coachOptions.map((c) => (
                                <option key={c} value={c}>
                                  {c}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingClassId(null)}
                            className="inline-flex items-center gap-1 rounded-md border border-ssci-border-strong bg-white px-3 py-1.5 text-xs font-semibold text-ssci-muted transition-colors hover:bg-[var(--illust-f2eee7)]"
                          >
                            <X className="h-3.5 w-3.5" />
                            Batal
                          </button>
                          <button
                            type="submit"
                            className="inline-flex items-center gap-1 rounded-md bg-ssci-success px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-ssci-success"
                          >
                            <Check className="h-3.5 w-3.5" />
                            Simpan Kelas
                          </button>
                        </div>
                      </form>
                    );
                  }

                  return (
                    <div
                      key={cls.id}
                      className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-1 last:pb-0"
                    >
                      <div>
                        <p className="text-sm font-bold text-ssci-ink">
                          {cls.name}
                        </p>
                        <p className="text-xs text-ssci-subtle">
                          {cls.schedule} · {cls.level} · {classStudentCount} siswa
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <select
                          aria-label={`Pelatih untuk ${cls.name}`}
                          value={cls.coachName}
                          onChange={(e) => {
                            updateClassRoom(cls.id, { coachName: e.target.value });
                            addAuditLog(
                              sessionUser.name,
                              "Ubah Pelatih Kelas",
                              `Pelatih kelas "${cls.name}" diubah ke ${e.target.value}.`
                            );
                            showNotice(
                              "ok",
                              `Pelatih kelas ${cls.name} diubah ke ${e.target.value}.`
                            );
                          }}
                          className="rounded-md border border-ssci-border-strong bg-white px-2.5 py-1.5 text-xs font-semibold text-ssci-ink"
                        >
                          {!coachOptions.includes(cls.coachName) && (
                            <option value={cls.coachName}>{cls.coachName}</option>
                          )}
                          {coachOptions.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingClassId(cls.id);
                            setEditClsName(cls.name);
                            setEditClsSchedule(cls.schedule);
                            setEditClsLevel(cls.level);
                            setEditClsCoach(cls.coachName);
                          }}
                          className="rounded-md border border-ssci-border bg-ssci-canvas p-2 text-ssci-ink transition-colors hover:bg-ssci-ink hover:text-white"
                          aria-label={`Edit kelas ${cls.name}`}
                          title="Edit Kelas"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        {classes.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmState({
                                title: "Hapus Kelas Ini?",
                                description: `Kelas "${cls.name}" akan dihapus. Siswa di dalamnya akan dipindahkan ke kelas aktif lainnya.`,
                                confirmLabel: "Ya, Hapus Kelas",
                                tone: "danger",
                                onConfirm: () => {
                                  deleteClassRoom(cls.id);
                                  if (editingClassId === cls.id) {
                                    setEditingClassId(null);
                                  }
                                  addAuditLog(
                                    sessionUser.name,
                                    "Hapus Kelas",
                                    `Menghapus kelas "${cls.name}".`
                                  );
                                  showNotice(
                                    "ok",
                                    `Kelas "${cls.name}" dihapus.`
                                  );
                                },
                              })
                            }
                            className="rounded-md border border-ssci-danger-border bg-ssci-danger-soft p-2 text-ssci-danger transition-colors hover:bg-ssci-danger hover:text-white"
                            aria-label={`Hapus kelas ${cls.name}`}
                            title="Hapus Kelas"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* COACH LIST WITH UPDATE & DELETE */}
            <div className="rounded-xl border border-ssci-border bg-white p-5">
              <h2 className="font-display text-base font-bold text-ssci-ink">
                Daftar pelatih aktif ({coaches.length})
              </h2>
              <div className="mt-3 divide-y divide-ssci-border">
                {coaches.map((coach) => {
                  const isEditingCoach = editingCoachId === coach.id;
                  const handledClassesCount = classes.filter(
                    (c) => c.coachName === coach.name
                  ).length;

                  if (isEditingCoach) {
                    return (
                      <form
                        key={coach.id}
                        onSubmit={(e) => {
                          e.preventDefault();
                          const cleanName = editCoachName.trim();
                          if (!cleanName) return;
                          const duplicate = coaches.some(
                            (c) =>
                              c.id !== coach.id &&
                              c.name.trim().toLowerCase() ===
                                cleanName.toLowerCase()
                          );
                          if (duplicate) {
                            showNotice(
                              "err",
                              `Nama pelatih "${cleanName}" sudah digunakan.`
                            );
                            return;
                          }
                          updateCoach(coach.id, {
                            name: cleanName,
                            title: editCoachTitle,
                            specialty: editCoachSpecialty,
                            phone: editCoachPhone,
                          });
                          addAuditLog(
                            sessionUser.name,
                            "Edit Pelatih",
                            `Memperbarui data pelatih "${coach.name}" → "${cleanName}".`
                          );
                          showNotice(
                            "ok",
                            `Data pelatih "${cleanName}" berhasil diperbarui.`
                          );
                          setEditingCoachId(null);
                        }}
                        className="my-2 space-y-3 rounded-lg border border-ssci-border bg-ssci-canvas p-3.5"
                      >
                        <div className="grid gap-3 sm:grid-cols-2">
                          <div>
                            <label
                              htmlFor={`edit-coach-name-${coach.id}`}
                              className="mb-1 block text-xs font-semibold text-ssci-ink"
                            >
                              Nama Pelatih
                            </label>
                            <input
                              id={`edit-coach-name-${coach.id}`}
                              type="text"
                              value={editCoachName}
                              onChange={(e) => setEditCoachName(e.target.value)}
                              required
                              className="w-full rounded-md border border-ssci-border-strong bg-white px-2.5 py-1.5 text-xs text-ssci-ink"
                            />
                          </div>
                          <div>
                            <label
                              htmlFor={`edit-coach-title-${coach.id}`}
                              className="mb-1 block text-xs font-semibold text-ssci-ink"
                            >
                              Gelar / Peran
                            </label>
                            <input
                              id={`edit-coach-title-${coach.id}`}
                              type="text"
                              value={editCoachTitle}
                              onChange={(e) => setEditCoachTitle(e.target.value)}
                              className="w-full rounded-md border border-ssci-border-strong bg-white px-2.5 py-1.5 text-xs text-ssci-ink"
                            />
                          </div>
                          <div>
                            <label
                              htmlFor={`edit-coach-specialty-${coach.id}`}
                              className="mb-1 block text-xs font-semibold text-ssci-ink"
                            >
                              Fokus / Spesialisasi
                            </label>
                            <input
                              id={`edit-coach-specialty-${coach.id}`}
                              type="text"
                              value={editCoachSpecialty}
                              onChange={(e) =>
                                setEditCoachSpecialty(e.target.value)
                              }
                              className="w-full rounded-md border border-ssci-border-strong bg-white px-2.5 py-1.5 text-xs text-ssci-ink"
                            />
                          </div>
                          <div>
                            <label
                              htmlFor={`edit-coach-phone-${coach.id}`}
                              className="mb-1 block text-xs font-semibold text-ssci-ink"
                            >
                              Kontak / No. WA
                            </label>
                            <input
                              id={`edit-coach-phone-${coach.id}`}
                              type="text"
                              value={editCoachPhone}
                              onChange={(e) => setEditCoachPhone(e.target.value)}
                              className="w-full rounded-md border border-ssci-border-strong bg-white px-2.5 py-1.5 text-xs text-ssci-ink"
                            />
                          </div>
                        </div>
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingCoachId(null)}
                            className="inline-flex items-center gap-1 rounded-md border border-ssci-border-strong bg-white px-3 py-1.5 text-xs font-semibold text-ssci-muted transition-colors hover:bg-[var(--illust-f2eee7)]"
                          >
                            <X className="h-3.5 w-3.5" />
                            Batal
                          </button>
                          <button
                            type="submit"
                            className="inline-flex items-center gap-1 rounded-md bg-ssci-success px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-ssci-success"
                          >
                            <Check className="h-3.5 w-3.5" />
                            Simpan Pelatih
                          </button>
                        </div>
                      </form>
                    );
                  }

                  return (
                    <div
                      key={coach.id}
                      className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-1 last:pb-0"
                    >
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-bold text-ssci-ink">
                            {coach.name}
                          </p>
                          <span className="rounded-md bg-[var(--illust-f2eee7)] px-2 py-0.5 text-xs font-semibold text-ssci-muted">
                            {handledClassesCount} kelas
                          </span>
                        </div>
                        <p className="text-xs text-ssci-subtle">
                          {[coach.title, coach.specialty, coach.phone]
                            .filter(Boolean)
                            .join(" · ") || "Pelatih Catur SSCI"}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingCoachId(coach.id);
                            setEditCoachName(coach.name);
                            setEditCoachTitle(coach.title ?? "");
                            setEditCoachSpecialty(coach.specialty ?? "");
                            setEditCoachPhone(coach.phone ?? "");
                          }}
                          className="rounded-md border border-ssci-border bg-ssci-canvas p-2 text-ssci-ink transition-colors hover:bg-ssci-ink hover:text-white"
                          aria-label={`Edit pelatih ${coach.name}`}
                          title="Edit Pelatih"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        {coaches.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmState({
                                title: "Hapus Pelatih Ini?",
                                description:
                                  handledClassesCount > 0
                                    ? `Pelatih "${coach.name}" saat ini mengampu ${handledClassesCount} kelas. Kelas tersebut akan dialihkan otomatis ke pelatih aktif lainnya.`
                                    : `Pelatih "${coach.name}" akan dihapus dari daftar pelatih aktif.`,
                                confirmLabel: "Ya, Hapus Pelatih",
                                tone: "danger",
                                onConfirm: () => {
                                  deleteCoach(coach.id);
                                  if (editingCoachId === coach.id) {
                                    setEditingCoachId(null);
                                  }
                                  addAuditLog(
                                    sessionUser.name,
                                    "Hapus Pelatih",
                                    `Menghapus pelatih "${coach.name}".`
                                  );
                                  showNotice(
                                    "ok",
                                    `Pelatih "${coach.name}" dihapus.`
                                  );
                                },
                              })
                            }
                            className="rounded-md border border-ssci-danger-border bg-ssci-danger-soft p-2 text-ssci-danger transition-colors hover:bg-ssci-danger hover:text-white"
                            aria-label={`Hapus pelatih ${coach.name}`}
                            title="Hapus Pelatih"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Move students between classes */}
            <div className="rounded-xl border border-ssci-border bg-white p-5">
              <h2 className="font-display text-base font-bold text-ssci-ink">
                Penempatan kelas siswa
              </h2>
              <div className="mt-3 divide-y divide-ssci-border">
                {pagedStudents.map((stu) => (
                  <div
                    key={stu.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs first:pt-1 last:pb-0"
                  >
                    <div>
                      <span className="font-bold text-ssci-ink">
                        {stu.name}
                      </span>
                      <span className="ml-2 text-ssci-subtle">
                        ({getSsciTitle(stu.xp).name})
                      </span>
                    </div>
                    <select
                      aria-label={`Kelas untuk ${stu.name}`}
                      value={stu.classId}
                      onChange={(e) => {
                        moveStudentClass(stu.id, e.target.value);
                        addAuditLog(
                          sessionUser.name,
                          "Pindah Kelas",
                          `${stu.name} dipindahkan ke kelas ${
                            classes.find((c) => c.id === e.target.value)?.name ??
                            e.target.value
                          }.`
                        );
                        showNotice("ok", `${stu.name} berhasil dipindah kelas.`);
                      }}
                      className="rounded-md border border-ssci-border-strong bg-white px-2.5 py-1.5 text-xs font-semibold text-ssci-ink"
                    >
                      {classes.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
              {students.length > 0 && (
                <div className="mt-3 flex items-center justify-between text-xs text-ssci-muted">
                  <span>
                    Halaman {placementPage} / {pageCount(students.length)}
                  </span>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      disabled={placementPage <= 1}
                      onClick={() => setPlacementPage((p) => Math.max(1, p - 1))}
                      className="rounded-md border border-ssci-border-strong px-2.5 py-1 font-semibold disabled:opacity-40"
                    >
                      Sebelumnya
                    </button>
                    <button
                      type="button"
                      disabled={placementPage >= pageCount(students.length)}
                      onClick={() => setPlacementPage((p) => p + 1)}
                      className="rounded-md border border-ssci-border-strong px-2.5 py-1 font-semibold disabled:opacity-40"
                    >
                      Berikutnya
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB: ADMIN VISUAL PUZZLE BUILDER */}
      {tab === "puzzleBuilder" && (
        <AdminPuzzleBuilder
          actorName={sessionUser.name}
          editingPuzzle={editingPuzzle}
          onDraftChange={setPuzzleDraftDirty}
          onCancelEdit={() => {
            setPuzzleDraftDirty(false);
            setEditingPuzzle(null);
          }}
          onPublished={(title) => {
            setPuzzleDraftDirty(false);
            showNotice(
              "ok",
              editingPuzzle
                ? `Perubahan puzzle "${title}" siap disinkronkan.`
                : `Puzzle "${title}" sudah diperiksa dan siap disinkronkan.`
            );
            setEditingPuzzle(null);
          }}
        />
      )}

      {/* TAB 4: CURRICULUM & ASSIGNMENTS */}
      {tab === "content" && (
        <div className="grid items-start gap-6 lg:grid-cols-2">
          <div className="rounded-xl border border-ssci-border bg-white p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-bold text-ssci-ink">
                Materi interaktif ({lessons.length})
              </h2>
              <button
                type="button"
                onClick={onOpenCoachLms}
                className="rounded-md border border-ssci-border-strong bg-white px-3 py-1.5 text-xs font-semibold text-ssci-ink transition-colors hover:bg-ssci-subtle-bg"
              >
                + Tambah via Editor
              </button>
            </div>
            <div className="mt-3 divide-y divide-ssci-border">
              {lessons.map((l) => (
                <div
                  key={l.id}
                  className="flex items-center justify-between gap-2 py-2.5 text-xs first:pt-1 last:pb-0"
                >
                  <div>
                    <p className="font-bold text-ssci-ink">{l.title}</p>
                    <p className="text-ssci-subtle tabular-nums">
                      {l.track} · {l.steps.length} langkah · +{l.xpReward} XP
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setConfirmState({
                        title: "Hapus Materi Interaktif?",
                        description: `Materi "${l.title}" akan diarsipkan dari daftar portal siswa.`,
                        confirmLabel: "Ya, Hapus Materi",
                        tone: "danger",
                        onConfirm: () => {
                          deleteLesson(l.id);
                          addAuditLog(
                            sessionUser.name,
                            "Hapus Materi",
                            `Menghapus lesson "${l.title}".`
                          );
                          showNotice("ok", `Lesson "${l.title}" dihapus.`);
                        },
                      })
                    }
                    className="rounded-md border border-ssci-danger-border bg-ssci-danger-soft p-2 text-ssci-danger transition-colors hover:bg-ssci-danger hover:text-white"
                    aria-label={`Hapus materi ${l.title}`}
                    title="Hapus Materi"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-6">
            <div className="rounded-xl border border-ssci-border bg-white p-5">
              <h2 className="font-display text-base font-bold text-ssci-ink">
                PR / Tugas aktif ({assignments.length})
              </h2>
              <div className="mt-3 divide-y divide-ssci-border">
                {assignments.map((a) => (
                  <div
                    key={a.id}
                    className="flex items-center justify-between gap-2 py-2.5 text-xs first:pt-1 last:pb-0"
                  >
                    <div>
                      <p className="font-bold text-ssci-ink">{a.title}</p>
                      <p className="text-ssci-subtle tabular-nums">
                        Tenggat: {formatTanggalId(a.dueDate)} · {a.coachName}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmState({
                          title: "Hapus PR / Tugas?",
                          description: `PR "${a.title}" akan dihapus dari kelas terkait.`,
                          confirmLabel: "Ya, Hapus PR",
                          tone: "danger",
                          onConfirm: () => {
                            deleteAssignment(a.id);
                            showNotice("ok", `PR "${a.title}" dihapus.`);
                          },
                        })
                      }
                      className="rounded-md border border-ssci-danger-border bg-ssci-danger-soft p-2 text-ssci-danger transition-colors hover:bg-ssci-danger hover:text-white"
                      aria-label={`Hapus PR ${a.title}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-ssci-border bg-white p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-base font-bold text-ssci-ink">
                  Bank puzzle taktik ({puzzles.length})
                </h2>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      void auditAllPuzzles().then((res) => {
                        addAuditLog(
                          sessionUser.name,
                          "Audit Puzzle",
                          `Audit ${res.total} puzzle: ${res.passed} valid, ${res.flagged} ditandai needs_review.`
                        );
                        showNotice(
                          res.flagged === 0 ? "ok" : "err",
                          `Audit selesai: ${res.passed}/${res.total} puzzle lolos FIDE & cek taktis (${res.flagged} needs_review).`
                        );
                      });
                    }}
                    className="inline-flex items-center gap-1 rounded-md border border-ssci-border-strong bg-ssci-canvas px-2.5 py-1 text-xs font-semibold text-ssci-ink hover:bg-ssci-subtle-bg"
                  >
                    <ShieldCheck className="h-3.5 w-3.5 text-ssci-success" />
                    Audit Semua Puzzle
                  </button>
                  {puzzleAudit && (
                    <span className="text-xs font-semibold text-ssci-muted tabular-nums">
                      {puzzleAudit.done}/{puzzleAudit.total}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setEditingPuzzle(null);
                      setTab("puzzleBuilder");
                    }}
                    className="rounded-md bg-ssci-rose px-2.5 py-1 text-xs font-semibold text-white hover:bg-ssci-rose-hover"
                  >
                    + Builder
                  </button>
                </div>
              </div>

              {/* Filter & Search Bank Puzzle */}
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <input
                  id="admin-puzzle-search"
                  aria-label="Cari judul atau tema puzzle"
                  type="text"
                  value={puzzleSearch}
                  onChange={(e) => setPuzzleSearch(e.target.value)}
                  placeholder="Cari judul/tema puzzle..."
                  className="min-w-[160px] flex-1 rounded-md border border-ssci-border-strong bg-ssci-canvas px-2.5 py-1.5 text-xs text-ssci-ink"
                />
                <select
                  id="admin-puzzle-status-filter"
                  aria-label="Filter status puzzle"
                  value={puzzleStatusFilter}
                  onChange={(e) =>
                    setPuzzleStatusFilter(
                      e.target.value as
                        | "all"
                        | "published"
                        | "draft"
                        | "needs_review"
                    )
                  }
                  className="rounded-md border border-ssci-border-strong bg-white px-2.5 py-1.5 text-xs font-semibold text-ssci-ink"
                >
                  <option value="all">Semua ({puzzles.length})</option>
                  <option value="published">Published</option>
                  <option value="draft">Draft</option>
                  <option value="needs_review">Needs Review</option>
                </select>
              </div>

              <div className="mt-3 max-h-64 divide-y divide-ssci-border overflow-y-auto pr-1">
                {filteredPuzzles.map((p) => {
                  const st = p.status ?? "published";
                  const sourceLabel =
                    p.source === "ssci_custom"
                      ? "Custom SSCI"
                      : p.source === "chesscom"
                      ? "Chess.com"
                      : "Lichess CC0";
                  return (
                    <div
                      key={p.id}
                      className="flex items-center justify-between gap-2 py-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="truncate font-semibold text-ssci-ink">
                            {p.title}
                          </p>
                          <span
                            className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                              st === "published"
                                ? "bg-emerald-50 text-emerald-700"
                                : st === "needs_review"
                                ? "bg-rose-50 text-rose-800"
                                : "bg-amber-50 text-amber-800"
                            }`}
                          >
                            {st}
                          </span>
                        </div>
                        <p className="font-mono text-xs text-ssci-subtle tabular-nums">
                          ELO {p.rating} · {sourceLabel}
                          {p.isEngineVerified ? " · Terverifikasi" : ""}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingPuzzle(p);
                            setTab("puzzleBuilder");
                          }}
                          className="rounded-md border border-ssci-border-strong bg-white p-1.5 text-ssci-ink hover:bg-ssci-subtle-bg"
                          aria-label={`Edit puzzle ${p.title}`}
                          title="Edit di Puzzle Builder"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmState({
                              title: "Hapus Puzzle?",
                              description: `Puzzle "${p.title}" akan diarsipkan dari bank soal siswa.`,
                              confirmLabel: "Ya, Hapus Puzzle",
                              tone: "danger",
                              onConfirm: () => {
                                deletePuzzle(p.id);
                                showNotice(
                                  "ok",
                                  `Puzzle "${p.title}" dihapus.`
                                );
                              },
                            })
                          }
                          className="rounded-md p-1.5 text-ssci-danger hover:bg-ssci-danger-soft"
                          aria-label={`Hapus puzzle ${p.title}`}
                          title="Hapus Puzzle"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: SETTINGS, BACKUP & AUDIT LOG */}
      {tab === "settings" && (
        <div className="grid items-start gap-6 lg:grid-cols-[1fr_1.2fr]">
          <div className="space-y-4">
            {/* AI Coach Quota Control */}
            <div className="rounded-xl border border-ssci-border bg-white p-5">
              <h2 className="font-display text-base font-bold text-ssci-ink">
                Kontrol kuota AI Coach Pipo
              </h2>
              <p className="mt-1 text-xs text-ssci-muted">
                Batasi pertanyaan Coach Pipo per siswa per hari untuk mengendalikan penggunaan API Gemini.
              </p>

              <div className="mt-4 flex flex-wrap gap-2">
                {[5, 8, 12, 20].map((val) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => {
                      setGlobalAiQuota(val);
                      addAuditLog(
                        sessionUser.name,
                        "Ubah Kuota AI",
                        `Kuota harian AI Coach diubah menjadi ${val} pertanyaan/siswa/hari.`
                      );
                      showNotice(
                        "ok",
                        `Kuota AI Coach seluruh siswa diatur ke ${val}x/hari.`
                      );
                    }}
                    className={`rounded-md border px-3.5 py-2 font-mono text-xs font-semibold tabular-nums transition-colors ${
                      globalAiDailyLimit === val
                        ? "border-ssci-rose bg-ssci-rose text-white"
                        : "border-ssci-border-strong bg-white text-ssci-ink hover:bg-ssci-subtle-bg"
                    }`}
                  >
                    {val}x / hari
                  </button>
                ))}
              </div>
            </div>

            {/* PRD v3: AI Response Cache & Database Storage Monitor */}
            <div className="rounded-xl border border-ssci-border bg-white p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Database className="h-4 w-4 text-ssci-rose" />
                  <h2 className="font-display text-base font-bold text-ssci-ink">
                    AI Response Cache &amp; Status Database v3
                  </h2>
                </div>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                    aiCacheStats?.storageMode === "postgresql"
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-amber-100 text-amber-900"
                  }`}
                >
                  {aiCacheStats?.storageMode === "postgresql"
                    ? "PostgreSQL Cloud (Drizzle)"
                    : "Server Local JSON (Siap Migrasi Postgres)"}
                </span>
              </div>
              <p className="mt-1 text-xs text-ssci-muted">
                Respons AI Coach Pipo disimpan dengan hash SHA-256 per posisi FEN+langkah
                untuk menghemat kuota Gemini API hingga ~70%.
              </p>

              <div className="mt-3 grid grid-cols-2 gap-3">
                <div className="rounded-lg bg-ssci-canvas p-3">
                  <p className="text-xs text-ssci-subtle">Entri Cache Tersimpan</p>
                  <p className="mt-0.5 font-mono text-xl font-extrabold text-ssci-ink tabular-nums">
                    {aiCacheStats?.totalEntries ?? 0}
                  </p>
                </div>
                <div className="rounded-lg bg-emerald-50 p-3">
                  <p className="inline-flex items-center gap-1 text-xs text-emerald-800">
                    <Zap className="h-3.5 w-3.5" />
                    Cache Hit (Hemat API)
                  </p>
                  <p className="mt-0.5 font-mono text-xl font-extrabold text-emerald-900 tabular-nums">
                    {aiCacheStats?.totalHits ?? 0}x
                  </p>
                </div>
              </div>

              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={fetchAiCacheStats}
                  className="inline-flex items-center gap-1.5 rounded-md border border-ssci-border-strong bg-white px-3 py-1.5 text-xs font-semibold text-ssci-ink hover:bg-ssci-subtle-bg"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Segarkan Statistik
                </button>
                <button
                  type="button"
                  disabled={clearingCache}
                  onClick={() =>
                    setConfirmState({
                      title: "Bersihkan AI Response Cache?",
                      description:
                        "Semua entri cache respons Coach Pipo akan dihapus. Pertanyaan berikutnya akan memanggil Gemini API kembali.",
                      confirmLabel: "Ya, Bersihkan Cache",
                      tone: "danger",
                      onConfirm: async () => {
                        setClearingCache(true);
                        try {
                          const res = await fetch("/api/admin/ai-cache", {
                            method: "DELETE",
                          });
                          if (res.ok) {
                            const d = (await res.json()) as {
                              deletedCount: number;
                            };
                            addAuditLog(
                              sessionUser.name,
                              "Bersihkan AI Cache",
                              `Menghapus ${d.deletedCount} entri cache AI Coach.`
                            );
                            showNotice(
                              "ok",
                              `Berhasil membersihkan ${d.deletedCount} entri AI Response Cache.`
                            );
                            fetchAiCacheStats();
                          }
                        } finally {
                          setClearingCache(false);
                        }
                      },
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-md border border-ssci-danger-border bg-ssci-danger-soft px-3 py-1.5 text-xs font-semibold text-ssci-danger hover:bg-ssci-danger-soft disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  {clearingCache ? "Membersihkan..." : "Bersihkan AI Cache"}
                </button>
              </div>
            </div>

            {/* Operational Maintenance & Backup */}
            <div className="space-y-2.5 rounded-xl border border-ssci-border bg-white p-5">
              <h2 className="font-display text-base font-bold text-ssci-ink">
                Operasional &amp; backup data
              </h2>

              <button
                type="button"
                onClick={() =>
                  setConfirmState({
                    title: "Reset Leaderboard Mingguan?",
                    description:
                      "XP mingguan seluruh siswa akan diatur ulang ke 0 dan Streak Freeze diisi ulang menjadi 2.",
                    confirmLabel: "Ya, Reset Mingguan",
                    tone: "primary",
                    onConfirm: () => {
                      resetWeeklyLeaderboard();
                      addAuditLog(
                        sessionUser.name,
                        "Reset Mingguan",
                        "Leaderboard mingguan di-reset ke 0 XP & Streak Freeze diisi ulang."
                      );
                      showNotice(
                        "ok",
                        "Leaderboard mingguan berhasil di-reset dan Streak Freeze siswa diisi ulang."
                      );
                    },
                  })
                }
                className="flex w-full items-center justify-between rounded-md border border-ssci-border-strong bg-white px-3.5 py-2.5 text-left text-xs font-semibold text-ssci-ink transition-colors hover:bg-ssci-subtle-bg"
              >
                <span>Reset Leaderboard Mingguan &amp; Isi Ulang Streak Freeze</span>
                <RefreshCw className="h-4 w-4 text-ssci-muted" />
              </button>

              <button
                type="button"
                onClick={exportAllStudentsCsv}
                className="flex w-full items-center justify-between rounded-md border border-ssci-border-strong bg-white px-3.5 py-2.5 text-left text-xs font-semibold text-ssci-ink transition-colors hover:bg-ssci-subtle-bg"
              >
                <span>Export Laporan Seluruh Siswa (CSV)</span>
                <Download className="h-4 w-4 text-ssci-muted" />
              </button>

              <button
                type="button"
                onClick={exportSchoolBackupJson}
                className="flex w-full items-center justify-between rounded-md border border-ssci-border-strong bg-white px-3.5 py-2.5 text-left text-xs font-semibold text-ssci-ink transition-colors hover:bg-ssci-subtle-bg"
              >
                <span>Download Backup Lengkap Sekolah (JSON)</span>
                <Download className="h-4 w-4 text-ssci-muted" />
              </button>

              <label
                htmlFor="admin-restore-backup-input"
                className="flex w-full cursor-pointer items-center justify-between rounded-md border border-ssci-border-strong bg-ssci-canvas px-3.5 py-2.5 text-left text-xs font-semibold text-ssci-ink transition-colors hover:bg-ssci-subtle-bg"
              >
                <span>Restore Backup Sekolah dari File JSON</span>
                <Upload className="h-4 w-4 text-ssci-rose-ink" />
                <input
                  id="admin-restore-backup-input"
                  type="file"
                  accept=".json,application/json"
                  onChange={handleRestoreBackupFile}
                  className="hidden"
                />
              </label>

              <button
                type="button"
                onClick={() =>
                  setConfirmState({
                    title: "Reset Seluruh Data Demo?",
                    description:
                      "Kurikulum, kelas, PR, dan progres siswa lokal akan dikembalikan ke data awal bawaan SSCI.",
                    confirmLabel: "Ya, Reset Data Demo",
                    tone: "danger",
                    onConfirm: () => {
                      resetDemoData();
                      showNotice(
                        "ok",
                        "Data demo lokal dikembalikan ke kondisi awal."
                      );
                    },
                  })
                }
                className="flex w-full items-center justify-between rounded-md border border-ssci-danger-border bg-ssci-danger-soft px-3.5 py-2.5 text-left text-xs font-semibold text-ssci-danger transition-colors hover:bg-ssci-danger hover:text-white"
              >
                <span>Reset Data Demo Kurikulum &amp; Progres Lokal</span>
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Full Audit Log */}
          <div className="rounded-xl border border-ssci-border bg-white p-5">
            <h2 className="font-display text-base font-bold text-ssci-ink">
              Audit log aktivitas admin ({auditLogs.length})
            </h2>
            <div className="mt-3 max-h-[460px] divide-y divide-ssci-border overflow-y-auto pr-1">
              {auditLogs.map((log) => (
                <div key={log.id} className="py-2.5 first:pt-1 last:pb-0">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-ssci-rose-ink">
                      {log.action}
                    </span>
                    <span className="font-mono text-xs text-ssci-subtle tabular-nums">
                      {log.timestamp}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-ssci-ink">
                    {log.detail}
                  </p>
                  <p className="mt-0.5 text-xs text-ssci-subtle">
                    Aktor: {log.actor}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmState)}
        title={confirmState?.title ?? ""}
        description={confirmState?.description ?? ""}
        confirmLabel={confirmState?.confirmLabel ?? "Konfirmasi"}
        danger={confirmState?.tone !== "primary"}
        onCancel={() => setConfirmState(null)}
        onConfirm={async () => {
          const fn = confirmState?.onConfirm;
          setConfirmState(null);
          if (fn) await fn();
        }}
      />
    </div>
  );
}
