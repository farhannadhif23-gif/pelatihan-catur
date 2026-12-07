"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  BookOpen,
  CheckCircle2,
  Download,
  KeyRound,
  Layers,
  Plus,
  RefreshCw,
  Search,
  Settings,
  ShieldAlert,
  Trash2,
  Upload,
  UserCheck,
  UserPlus,
  Users,
  UserX,
} from "lucide-react";
import type { AuthRole, SafeAccountInfo, SessionUser } from "@/lib/auth";
import { useSsci } from "@/lib/store";
import { getSsciTitle } from "@/types/ssci";

type AdminTab = "overview" | "users" | "classes" | "content" | "settings";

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
    lessons,
    puzzles,
    assignments,
    globalAiDailyLimit,
    auditLogs,
    addStudent,
    deleteStudentByUsername,
    moveStudentClass,
    createClassRoom,
    updateClassRoom,
    deleteClassRoom,
    deleteLesson,
    deletePuzzle,
    deleteAssignment,
    setGlobalAiQuota,
    resetWeeklyLeaderboard,
    addAuditLog,
    resetDemoData,
  } = useSsci();

  const [tab, setTab] = useState<AdminTab>("overview");
  const [accounts, setAccounts] = useState<SafeAccountInfo[]>([]);
  const [loadingAccounts, setLoadingAccounts] = useState(true);
  const [statusBanner, setStatusBanner] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  // User filter & creation state
  const [searchQuery, setSearchQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState<"all" | AuthRole>("all");
  const [newRole, setNewRole] = useState<AuthRole>("student");
  const [newName, setNewName] = useState("");
  const [newUsername, setNewUsername] = useState("");
  const [newPassword, setNewPassword] = useState("catur123");
  const [newAge, setNewAge] = useState("9");
  const [newClassId, setNewClassId] = useState(classes[0]?.id ?? "");

  // Bulk CSV import state
  const [showCsvImport, setShowCsvImport] = useState(false);
  const [csvText, setCsvText] = useState(
    "Farhan Wijaya,10,catur123\nNayla Putri,8,catur123"
  );
  const [csvClassId, setCsvClassId] = useState(classes[0]?.id ?? "");

  // Inline reset password state
  const [resetTarget, setResetTarget] = useState<string | null>(null);
  const [resetPasswordVal, setResetPasswordVal] = useState("ssci2026");

  // New class form
  const [clsName, setClsName] = useState("");
  const [clsSchedule, setClsSchedule] = useState("Sabtu, 13:00 – 14:30 WIB");
  const [clsLevel, setClsLevel] = useState("01 Basic (Pemula)");
  const [clsCoach, setClsCoach] = useState("Coach Dimas");

  const showNotice = useCallback((type: "ok" | "err", text: string) => {
    setStatusBanner({ type, text });
    setTimeout(() => setStatusBanner(null), 5000);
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

  useEffect(() => {
    fetchAccounts();
  }, [fetchAccounts]);

  const coachOptions = useMemo(() => {
    const names = accounts
      .filter((a) => a.role === "coach" || a.role === "admin")
      .map((a) => a.name);
    return names.length > 0 ? names : ["Coach Dimas"];
  }, [accounts]);

  const filteredAccounts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return accounts.filter((acc) => {
      if (roleFilter !== "all" && acc.role !== roleFilter) return false;
      if (!q) return true;
      return (
        acc.name.toLowerCase().includes(q) ||
        acc.username.toLowerCase().includes(q)
      );
    });
  }, [accounts, searchQuery, roleFilter]);

  const totalAiUsedToday = useMemo(
    () => students.reduce((acc, s) => acc + s.aiCoachQuotaUsedToday, 0),
    [students]
  );

  const activeStudentsCount = accounts.filter(
    (a) => a.role === "student" && a.isActive
  ).length;
  const activeCoachesCount = accounts.filter(
    (a) => a.role === "coach" && a.isActive
  ).length;

  async function handleCreateAccount(e: React.FormEvent) {
    e.preventDefault();
    const cleanName = newName.trim();
    if (!cleanName) return;
    const autoUname =
      newUsername.trim() ||
      `${cleanName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ".")
        .replace(/^\.+|\.+$/g, "")}.ssci`;
    const studentId = newRole === "student" ? `stu-${Date.now()}` : undefined;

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
    await fetchAccounts();
  }

  async function handleBulkImportCsv() {
    const lines = csvText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) return;

    const items = lines.map((line, idx) => {
      const [rawName, rawAge, rawPass] = line.split(",").map((s) => s.trim());
      const name = rawName || `Siswa ${idx + 1}`;
      const uname = `${name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ".")
        .replace(/^\.+|\.+$/g, "")}.ssci`;
      return {
        name,
        username: uname,
        password: rawPass && rawPass.length >= 6 ? rawPass : "catur123",
        role: "student" as const,
        studentId: `stu-csv-${Date.now()}-${idx}`,
        age: Number(rawAge) || 9,
      };
    });

    const res = await fetch("/api/auth/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "bulk_create",
        items: items.map(({ name, username, password, role, studentId }) => ({
          name,
          username,
          password,
          role,
          studentId,
        })),
      }),
    });
    const data = (await res.json()) as {
      ok?: boolean;
      created?: SafeAccountInfo[];
      errors?: string[];
      error?: string;
    };

    if (!res.ok || !data.ok) {
      showNotice("err", data.error ?? "Import massal gagal.");
      return;
    }

    const createdList = data.created ?? [];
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
      `Password @${username} berhasil diubah menjadi "${resetPasswordVal}".`
    );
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

  function exportAllStudentsCsv() {
    const header =
      "Nama,Username,Usia,Kelas,XP_Total,XP_Mingguan,Streak,Rating_Taktik,Lesson_Selesai,Puzzle_Selesai";
    const rows = students.map((s) => {
      const cls = classes.find((c) => c.id === s.classId)?.name ?? s.classId;
      return `"${s.name}",${s.username},${s.age},"${cls}",${s.xp},${s.weeklyXp},${s.streak},${s.puzzleRating},${Object.keys(s.completedLessons).length},${s.solvedPuzzleIds.length}`;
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
      exportedAt: new Date().toISOString(),
      exportedBy: sessionUser.username,
      accounts,
      classes,
      students,
      lessonsCount: lessons.length,
      puzzlesCount: puzzles.length,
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
      "Mengunduh backup lengkap data portal sekolah."
    );
  }

  const tabs: { id: AdminTab; label: string; icon: React.ReactNode }[] = [
    { id: "overview", label: "Ringkasan", icon: <Activity className="h-4 w-4" /> },
    { id: "users", label: "Manajemen Akun", icon: <Users className="h-4 w-4" /> },
    { id: "classes", label: "Kelas & Pelatih", icon: <Layers className="h-4 w-4" /> },
    { id: "content", label: "Kurikulum & PR", icon: <BookOpen className="h-4 w-4" /> },
    { id: "settings", label: "Pengaturan & Log", icon: <Settings className="h-4 w-4" /> },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 border-b border-[#e4dfd8] pb-5 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-[#161b26] sm:text-3xl">
            Panel Admin Sekolah SSCI
          </h1>
          <p className="mt-1 text-sm text-[#525b6c]">
            Kelola akun siswa &amp; pelatih, kelas, kurikulum, kuota AI Coach, backup data, dan keamanan portal ({sessionUser.name}).
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenCoachLms}
          className="inline-flex min-h-[40px] items-center gap-2 rounded-md border border-[#cfc8be] bg-white px-4 py-2 text-xs font-semibold text-[#161b26] transition-colors hover:bg-[#f1ede8]"
        >
          <BookOpen className="h-4 w-4" />
          Buka Coach LMS &amp; Editor Papan
        </button>
      </div>

      {/* Tab Bar */}
      <div className="flex flex-wrap gap-1.5">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`inline-flex min-h-[38px] items-center gap-2 rounded-md border px-3.5 py-2 text-xs font-semibold transition-colors ${
              tab === t.id
                ? "border-[#c04954] bg-[#c04954] text-white"
                : "border-[#cfc8be] bg-white text-[#525b6c] hover:bg-[#f1ede8] hover:text-[#161b26]"
            }`}
          >
            {t.icon}
            {t.label}
          </button>
        ))}
      </div>

      {/* Global Feedback Banner */}
      {statusBanner && (
        <div
          role={statusBanner.type === "ok" ? "status" : "alert"}
          className={`flex items-center gap-2.5 rounded-md border px-4 py-3 text-xs font-semibold ${
            statusBanner.type === "ok"
              ? "border-[#bfe6d2] bg-[#edf8f2] text-[#176644]"
              : "border-[#fecdca] bg-[#fef3f2] text-[#b42318]"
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
            className="grid grid-cols-2 divide-y divide-[#e4dfd8] overflow-hidden rounded-xl border border-[#e4dfd8] bg-white sm:grid-cols-4 sm:divide-x sm:divide-y-0"
          >
            <div className="p-4">
              <p className="text-xs text-[#667085]">Akun aktif</p>
              <p className="mt-1 font-display text-2xl font-extrabold text-[#161b26] tabular-nums">
                {activeStudentsCount}
              </p>
              <p className="mt-0.5 text-xs text-[#525b6c] tabular-nums">
                Siswa · {activeCoachesCount} Pelatih · {accounts.length} total
              </p>
            </div>

            <div className="p-4">
              <p className="text-xs text-[#667085]">Kelas berjalan</p>
              <p className="mt-1 font-display text-2xl font-extrabold text-[#161b26] tabular-nums">
                {classes.length}
              </p>
              <p className="mt-0.5 text-xs text-[#525b6c] tabular-nums">
                {assignments.length} paket PR aktif
              </p>
            </div>

            <div className="p-4">
              <p className="text-xs text-[#667085]">Bank konten SSCI</p>
              <p className="mt-1 font-display text-2xl font-extrabold text-[#161b26] tabular-nums">
                {lessons.length + puzzles.length}
              </p>
              <p className="mt-0.5 text-xs text-[#525b6c] tabular-nums">
                {lessons.length} materi · {puzzles.length} puzzle
              </p>
            </div>

            <div className="p-4">
              <p className="text-xs text-[#667085]">Kuota AI hari ini</p>
              <p className="mt-1 font-display text-2xl font-extrabold text-[#161b26] tabular-nums">
                {totalAiUsedToday}
              </p>
              <p className="mt-0.5 text-xs text-[#525b6c] tabular-nums">
                Batas per siswa: {globalAiDailyLimit}x/hari
              </p>
            </div>
          </section>

          <div className="grid items-start gap-6 lg:grid-cols-[1.3fr_1fr]">
            {/* Class summary table */}
            <div className="rounded-xl border border-[#e4dfd8] bg-white p-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-base font-bold text-[#161b26]">
                  Ringkasan performa per kelas
                </h2>
                <button
                  type="button"
                  onClick={exportAllStudentsCsv}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-md border border-[#cfc8be] bg-white px-3 py-1.5 text-xs font-semibold text-[#161b26] transition-colors hover:bg-[#f1ede8]"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export CSV
                </button>
              </div>

              <div className="mt-3 divide-y divide-[#e4dfd8]">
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
                        <p className="text-sm font-bold text-[#161b26]">
                          {cls.name}
                        </p>
                        <p className="text-xs text-[#667085]">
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
                        <span className="font-mono text-[#176644]">
                          {totalWeeklyXp} XP/mgg
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Latest Audit Logs */}
            <div className="rounded-xl border border-[#e4dfd8] bg-white p-5">
              <h2 className="font-display text-base font-bold text-[#161b26]">
                Log aktivitas terbaru
              </h2>
              <div className="mt-3 divide-y divide-[#e4dfd8]">
                {auditLogs.slice(0, 6).map((log) => (
                  <div key={log.id} className="py-2.5 first:pt-1 last:pb-0">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[#a4343f]">
                        {log.action}
                      </span>
                      <span className="font-mono text-[11px] text-[#667085] tabular-nums">
                        {log.timestamp}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-[#161b26]">
                      {log.detail}
                    </p>
                    <p className="mt-0.5 text-[11px] text-[#667085]">
                      Oleh: {log.actor}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: USER ACCOUNT MANAGEMENT (REAL SERVER CRUD) */}
      {tab === "users" && (
        <div className="space-y-6">
          {/* Create Account Form + CSV Bulk Import */}
          <div className="rounded-xl border border-[#e4dfd8] bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-bold text-[#161b26]">
                  Tambah akun baru (Siswa / Pelatih / Admin)
                </h2>
                <p className="mt-0.5 text-xs text-[#667085]">
                  Akun tersimpan di server autentikasi portal.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCsvImport((v) => !v)}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-[#cfc8be] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#161b26] transition-colors hover:bg-[#f1ede8]"
              >
                <Upload className="h-3.5 w-3.5" />
                {showCsvImport ? "Tutup Import CSV" : "Import Massal Siswa (CSV)"}
              </button>
            </div>

            {showCsvImport && (
              <div className="mt-4 space-y-3 rounded-lg border border-[#e4dfd8] bg-[#f7f5f2] p-4">
                <label
                  htmlFor="admin-csv-bulk"
                  className="block text-xs font-semibold text-[#161b26]"
                >
                  Format per baris:{" "}
                  <code className="font-mono text-[#a4343f]">
                    Nama Lengkap,Usia,Password
                  </code>
                </label>
                <textarea
                  id="admin-csv-bulk"
                  rows={3}
                  value={csvText}
                  onChange={(e) => setCsvText(e.target.value)}
                  className="w-full rounded-md border border-[#cfc8be] bg-white p-3 font-mono text-xs text-[#161b26]"
                />
                <div className="flex flex-wrap items-center gap-3">
                  <select
                    aria-label="Pilih kelas untuk import CSV"
                    value={csvClassId}
                    onChange={(e) => setCsvClassId(e.target.value)}
                    className="rounded-md border border-[#cfc8be] bg-white px-3 py-2 text-xs font-semibold text-[#161b26]"
                  >
                    {classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        Masukkan ke: {c.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={handleBulkImportCsv}
                    className="rounded-md bg-[#c04954] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#a73a44]"
                  >
                    Proses Import Massal
                  </button>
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
                  className="mb-1 block text-xs font-semibold text-[#525b6c]"
                >
                  Peran
                </label>
                <select
                  id="admin-new-role"
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as AuthRole)}
                  className="w-full rounded-md border border-[#cfc8be] bg-white px-3 py-2 text-sm text-[#161b26]"
                >
                  <option value="student">Siswa</option>
                  <option value="coach">Pelatih</option>
                  <option value="admin">Admin</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="admin-new-name"
                  className="mb-1 block text-xs font-semibold text-[#525b6c]"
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
                  className="w-full rounded-md border border-[#cfc8be] bg-white px-3 py-2 text-sm text-[#161b26]"
                />
              </div>

              <div>
                <label
                  htmlFor="admin-new-username"
                  className="mb-1 block text-xs font-semibold text-[#525b6c]"
                >
                  Username (opsional)
                </label>
                <input
                  id="admin-new-username"
                  type="text"
                  value={newUsername}
                  onChange={(e) => setNewUsername(e.target.value)}
                  placeholder="Otomatis dari nama"
                  className="w-full rounded-md border border-[#cfc8be] bg-white px-3 py-2 text-sm text-[#161b26]"
                />
              </div>

              <div>
                <label
                  htmlFor="admin-new-password"
                  className="mb-1 block text-xs font-semibold text-[#525b6c]"
                >
                  Password awal
                </label>
                <input
                  id="admin-new-password"
                  type="text"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Min 6 karakter"
                  required
                  className="w-full rounded-md border border-[#cfc8be] bg-white px-3 py-2 text-sm text-[#161b26]"
                />
              </div>

              {newRole === "student" ? (
                <div>
                  <label
                    htmlFor="admin-new-class"
                    className="mb-1 block text-xs font-semibold text-[#525b6c]"
                  >
                    Kelas siswa
                  </label>
                  <select
                    id="admin-new-class"
                    value={newClassId}
                    onChange={(e) => setNewClassId(e.target.value)}
                    className="w-full rounded-md border border-[#cfc8be] bg-white px-3 py-2 text-sm text-[#161b26]"
                  >
                    {classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div className="flex h-[38px] items-center rounded-md border border-dashed border-[#cfc8be] px-3 text-xs text-[#667085]">
                  Akses Staf SSCI
                </div>
              )}

              <button
                type="submit"
                className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-md bg-[#c04954] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#a73a44]"
              >
                <UserPlus className="h-4 w-4" />
                Buat Akun
              </button>
            </form>
          </div>

          {/* Accounts Table */}
          <div className="rounded-xl border border-[#e4dfd8] bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="relative min-w-[220px] max-w-sm flex-1">
                <label htmlFor="admin-account-search" className="sr-only">
                  Cari nama atau username akun
                </label>
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#667085]" />
                <input
                  id="admin-account-search"
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari nama atau username..."
                  className="w-full rounded-md border border-[#cfc8be] bg-white py-2 pl-9 pr-3 text-sm text-[#161b26]"
                />
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {(["all", "student", "coach", "admin"] as const).map((rf) => (
                  <button
                    key={rf}
                    type="button"
                    onClick={() => setRoleFilter(rf)}
                    className={`rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors ${
                      roleFilter === rf
                        ? "border-[#c04954] bg-[#c04954] text-white"
                        : "border-[#cfc8be] bg-white text-[#525b6c] hover:bg-[#f1ede8]"
                    }`}
                  >
                    {rf === "all"
                      ? `Semua (${accounts.length})`
                      : rf === "student"
                      ? "Siswa"
                      : rf === "coach"
                      ? "Pelatih"
                      : "Admin"}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-4 overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead className="border-b border-[#cfc8be] bg-[#f7f5f2] text-xs font-semibold text-[#525b6c]">
                  <tr>
                    <th className="px-4 py-3">Nama &amp; Username</th>
                    <th className="px-3 py-3">Peran</th>
                    <th className="px-3 py-3">Status</th>
                    <th className="px-3 py-3">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e4dfd8]">
                  {loadingAccounts ? (
                    <tr>
                      <td colSpan={4} className="py-6 text-center text-xs text-[#667085]">
                        Memuat daftar akun...
                      </td>
                    </tr>
                  ) : (
                    filteredAccounts.map((acc) => {
                      const isSelf =
                        acc.username.toLowerCase() ===
                        sessionUser.username.toLowerCase();
                      return (
                        <tr key={acc.id} className="hover:bg-[#f7f5f2]">
                          <td className="px-4 py-3">
                            <p className="font-bold text-[#161b26]">
                              {acc.name} {isSelf && "(Anda)"}
                            </p>
                            <p className="font-mono text-xs text-[#667085]">
                              @{acc.username} · dibuat {acc.createdAt}
                            </p>
                          </td>
                          <td className="px-3 py-3">
                            <span
                              className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                                acc.role === "admin"
                                  ? "border-[#161b26] bg-[#161b26] text-white"
                                  : acc.role === "coach"
                                  ? "border-[#f3cfd3] bg-[#fdf2f3] text-[#a4343f]"
                                  : "border-[#e4dfd8] bg-[#f7f5f2] text-[#525b6c]"
                              }`}
                            >
                              {acc.role}
                            </span>
                          </td>
                          <td className="px-3 py-3">
                            <span
                              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                                acc.isActive
                                  ? "border-[#bfe6d2] bg-[#edf8f2] text-[#176644]"
                                  : "border-[#fecdca] bg-[#fef3f2] text-[#b42318]"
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
                                  type="text"
                                  value={resetPasswordVal}
                                  onChange={(e) =>
                                    setResetPasswordVal(e.target.value)
                                  }
                                  className="w-28 rounded-md border border-[#cfc8be] bg-white px-2 py-1 text-xs"
                                  placeholder="Password baru"
                                />
                                <button
                                  type="button"
                                  onClick={() => handleResetPassword(acc.username)}
                                  className="rounded-md bg-[#c04954] px-2.5 py-1 text-xs font-semibold text-white"
                                >
                                  Simpan
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setResetTarget(null)}
                                  className="text-xs font-semibold text-[#525b6c] hover:underline"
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
                                    setResetPasswordVal("ssci2026");
                                  }}
                                  className="inline-flex items-center gap-1 rounded-md border border-[#cfc8be] bg-white px-2.5 py-1 text-xs font-semibold text-[#161b26] transition-colors hover:bg-[#f1ede8]"
                                >
                                  <KeyRound className="h-3 w-3" />
                                  Reset Sandi
                                </button>
                                {!isSelf && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => handleToggleActive(acc)}
                                      className="inline-flex items-center gap-1 rounded-md border border-[#cfc8be] bg-white px-2.5 py-1 text-xs font-semibold text-[#525b6c] transition-colors hover:bg-[#f1ede8]"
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
                                      onClick={() => handleDeleteAccount(acc)}
                                      className="inline-flex items-center gap-1 rounded-md border border-[#fecdca] bg-[#fef3f2] px-2.5 py-1 text-xs font-semibold text-[#b42318] transition-colors hover:bg-[#b42318] hover:text-white"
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
          </div>
        </div>
      )}

      {/* TAB 3: CLASSES & STUDENT ALLOCATION */}
      {tab === "classes" && (
        <div className="grid items-start gap-6 lg:grid-cols-[1fr_1.3fr]">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!clsName.trim()) return;
              createClassRoom({
                name: clsName.trim(),
                schedule: clsSchedule.trim(),
                level: clsLevel,
                coachName: clsCoach,
              });
              addAuditLog(
                sessionUser.name,
                "Buat Kelas",
                `Membuat kelas baru "${clsName.trim()}" (${clsCoach}).`
              );
              showNotice("ok", `Kelas "${clsName.trim()}" berhasil ditambahkan.`);
              setClsName("");
            }}
            className="space-y-4 rounded-xl border border-[#e4dfd8] bg-white p-5"
          >
            <h2 className="font-display text-base font-bold text-[#161b26]">
              Buat kelas baru
            </h2>

            <div>
              <label
                htmlFor="admin-cls-name"
                className="mb-1 block text-xs font-semibold text-[#161b26]"
              >
                Nama Kelas
              </label>
              <input
                id="admin-cls-name"
                type="text"
                value={clsName}
                onChange={(e) => setClsName(e.target.value)}
                placeholder="Contoh: Kelas Advance Minggu Sore"
                required
                className="w-full rounded-md border border-[#cfc8be] bg-white px-3 py-2 text-sm text-[#161b26]"
              />
            </div>

            <div>
              <label
                htmlFor="admin-cls-schedule"
                className="mb-1 block text-xs font-semibold text-[#161b26]"
              >
                Jadwal Pertemuan Offline
              </label>
              <input
                id="admin-cls-schedule"
                type="text"
                value={clsSchedule}
                onChange={(e) => setClsSchedule(e.target.value)}
                className="w-full rounded-md border border-[#cfc8be] bg-white px-3 py-2 text-sm text-[#161b26]"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="admin-cls-level"
                  className="mb-1 block text-xs font-semibold text-[#161b26]"
                >
                  Level Program
                </label>
                <select
                  id="admin-cls-level"
                  value={clsLevel}
                  onChange={(e) => setClsLevel(e.target.value)}
                  className="w-full rounded-md border border-[#cfc8be] bg-white px-3 py-2 text-sm text-[#161b26]"
                >
                  <option value="01 Basic (Pemula)">01 Basic (Pemula)</option>
                  <option value="02 Intermediate (Taktik)">
                    02 Intermediate (Taktik)
                  </option>
                  <option value="03 Advance (Endgame & Turnamen)">
                    03 Advance (Endgame &amp; Turnamen)
                  </option>
                </select>
              </div>
              <div>
                <label
                  htmlFor="admin-cls-coach"
                  className="mb-1 block text-xs font-semibold text-[#161b26]"
                >
                  Pelatih Pengampu
                </label>
                <select
                  id="admin-cls-coach"
                  value={clsCoach}
                  onChange={(e) => setClsCoach(e.target.value)}
                  className="w-full rounded-md border border-[#cfc8be] bg-white px-3 py-2 text-sm text-[#161b26]"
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
              className="inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-md bg-[#c04954] py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#a73a44]"
            >
              <Plus className="h-4 w-4" />
              Tambahkan Kelas
            </button>
          </form>

          <div className="space-y-4">
            <div className="rounded-xl border border-[#e4dfd8] bg-white p-5">
              <h2 className="font-display text-base font-bold text-[#161b26]">
                Daftar kelas aktif ({classes.length})
              </h2>
              <div className="mt-3 divide-y divide-[#e4dfd8]">
                {classes.map((cls) => (
                  <div
                    key={cls.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-1 last:pb-0"
                  >
                    <div>
                      <p className="text-sm font-bold text-[#161b26]">{cls.name}</p>
                      <p className="text-xs text-[#667085]">
                        {cls.schedule} · {cls.level}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <select
                        aria-label={`Pelatih untuk ${cls.name}`}
                        value={cls.coachName}
                        onChange={(e) => {
                          updateClassRoom(cls.id, { coachName: e.target.value });
                          showNotice(
                            "ok",
                            `Pelatih kelas ${cls.name} diubah ke ${e.target.value}.`
                          );
                        }}
                        className="rounded-md border border-[#cfc8be] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#161b26]"
                      >
                        {coachOptions.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                      {classes.length > 1 && (
                        <button
                          type="button"
                          onClick={() => {
                            deleteClassRoom(cls.id);
                            addAuditLog(
                              sessionUser.name,
                              "Hapus Kelas",
                              `Menghapus kelas "${cls.name}".`
                            );
                            showNotice("ok", `Kelas "${cls.name}" dihapus.`);
                          }}
                          className="rounded-md border border-[#fecdca] bg-[#fef3f2] p-2 text-[#b42318] transition-colors hover:bg-[#b42318] hover:text-white"
                          aria-label={`Hapus kelas ${cls.name}`}
                          title="Hapus Kelas"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Move students between classes */}
            <div className="rounded-xl border border-[#e4dfd8] bg-white p-5">
              <h2 className="font-display text-base font-bold text-[#161b26]">
                Penempatan kelas siswa
              </h2>
              <div className="mt-3 divide-y divide-[#e4dfd8]">
                {students.map((stu) => (
                  <div
                    key={stu.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs first:pt-1 last:pb-0"
                  >
                    <div>
                      <span className="font-bold text-[#161b26]">
                        {stu.name}
                      </span>
                      <span className="ml-2 text-[#667085]">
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
                      className="rounded-md border border-[#cfc8be] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#161b26]"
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
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: CURRICULUM & ASSIGNMENTS */}
      {tab === "content" && (
        <div className="grid items-start gap-6 lg:grid-cols-2">
          <div className="rounded-xl border border-[#e4dfd8] bg-white p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-bold text-[#161b26]">
                Materi interaktif ({lessons.length})
              </h2>
              <button
                type="button"
                onClick={onOpenCoachLms}
                className="rounded-md border border-[#cfc8be] bg-white px-3 py-1.5 text-xs font-semibold text-[#161b26] transition-colors hover:bg-[#f1ede8]"
              >
                + Tambah via Editor
              </button>
            </div>
            <div className="mt-3 divide-y divide-[#e4dfd8]">
              {lessons.map((l) => (
                <div
                  key={l.id}
                  className="flex items-center justify-between gap-2 py-2.5 text-xs first:pt-1 last:pb-0"
                >
                  <div>
                    <p className="font-bold text-[#161b26]">{l.title}</p>
                    <p className="text-[#667085] tabular-nums">
                      {l.track} · {l.steps.length} langkah · +{l.xpReward} XP
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      deleteLesson(l.id);
                      addAuditLog(
                        sessionUser.name,
                        "Hapus Materi",
                        `Menghapus lesson "${l.title}".`
                      );
                      showNotice("ok", `Lesson "${l.title}" dihapus.`);
                    }}
                    className="rounded-md border border-[#fecdca] bg-[#fef3f2] p-2 text-[#b42318] transition-colors hover:bg-[#b42318] hover:text-white"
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
            <div className="rounded-xl border border-[#e4dfd8] bg-white p-5">
              <h2 className="font-display text-base font-bold text-[#161b26]">
                PR / Tugas aktif ({assignments.length})
              </h2>
              <div className="mt-3 divide-y divide-[#e4dfd8]">
                {assignments.map((a) => (
                  <div
                    key={a.id}
                    className="flex items-center justify-between gap-2 py-2.5 text-xs first:pt-1 last:pb-0"
                  >
                    <div>
                      <p className="font-bold text-[#161b26]">{a.title}</p>
                      <p className="text-[#667085] tabular-nums">
                        Tenggat: {a.dueDate} · {a.coachName}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        deleteAssignment(a.id);
                        showNotice("ok", `PR "${a.title}" dihapus.`);
                      }}
                      className="rounded-md border border-[#fecdca] bg-[#fef3f2] p-2 text-[#b42318] transition-colors hover:bg-[#b42318] hover:text-white"
                      aria-label={`Hapus PR ${a.title}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-[#e4dfd8] bg-white p-5">
              <h2 className="font-display text-base font-bold text-[#161b26]">
                Bank puzzle taktik ({puzzles.length})
              </h2>
              <div className="mt-3 max-h-56 divide-y divide-[#e4dfd8] overflow-y-auto pr-1">
                {puzzles.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between gap-2 py-2 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-[#161b26]">{p.title}</p>
                      <p className="font-mono text-[11px] text-[#667085] tabular-nums">
                        ELO {p.rating} ·{" "}
                        {p.source === "ssci_custom" ? "Custom SSCI" : "Lichess CC0"}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => deletePuzzle(p.id)}
                      className="rounded-md p-1.5 text-[#b42318] hover:bg-[#fef3f2]"
                      aria-label={`Hapus puzzle ${p.title}`}
                      title="Hapus Puzzle"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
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
            <div className="rounded-xl border border-[#e4dfd8] bg-white p-5">
              <h2 className="font-display text-base font-bold text-[#161b26]">
                Kontrol kuota AI Coach Pipo
              </h2>
              <p className="mt-1 text-xs text-[#525b6c]">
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
                        ? "border-[#c04954] bg-[#c04954] text-white"
                        : "border-[#cfc8be] bg-white text-[#161b26] hover:bg-[#f1ede8]"
                    }`}
                  >
                    {val}x / hari
                  </button>
                ))}
              </div>
            </div>

            {/* Operational Maintenance & Backup */}
            <div className="space-y-2.5 rounded-xl border border-[#e4dfd8] bg-white p-5">
              <h2 className="font-display text-base font-bold text-[#161b26]">
                Operasional &amp; backup data
              </h2>

              <button
                type="button"
                onClick={() => {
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
                }}
                className="flex w-full items-center justify-between rounded-md border border-[#cfc8be] bg-white px-3.5 py-2.5 text-left text-xs font-semibold text-[#161b26] transition-colors hover:bg-[#f1ede8]"
              >
                <span>Reset Leaderboard Mingguan &amp; Isi Ulang Streak Freeze</span>
                <RefreshCw className="h-4 w-4 text-[#525b6c]" />
              </button>

              <button
                type="button"
                onClick={exportAllStudentsCsv}
                className="flex w-full items-center justify-between rounded-md border border-[#cfc8be] bg-white px-3.5 py-2.5 text-left text-xs font-semibold text-[#161b26] transition-colors hover:bg-[#f1ede8]"
              >
                <span>Export Laporan Seluruh Siswa (CSV)</span>
                <Download className="h-4 w-4 text-[#525b6c]" />
              </button>

              <button
                type="button"
                onClick={exportSchoolBackupJson}
                className="flex w-full items-center justify-between rounded-md border border-[#cfc8be] bg-white px-3.5 py-2.5 text-left text-xs font-semibold text-[#161b26] transition-colors hover:bg-[#f1ede8]"
              >
                <span>Download Backup Lengkap Sekolah (JSON)</span>
                <Download className="h-4 w-4 text-[#525b6c]" />
              </button>

              <button
                type="button"
                onClick={() => {
                  resetDemoData();
                  showNotice("ok", "Data demo lokal dikembalikan ke kondisi awal.");
                }}
                className="flex w-full items-center justify-between rounded-md border border-[#fecdca] bg-[#fef3f2] px-3.5 py-2.5 text-left text-xs font-semibold text-[#b42318] transition-colors hover:bg-[#b42318] hover:text-white"
              >
                <span>Reset Data Demo Kurikulum &amp; Progres Lokal</span>
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Full Audit Log */}
          <div className="rounded-xl border border-[#e4dfd8] bg-white p-5">
            <h2 className="font-display text-base font-bold text-[#161b26]">
              Audit log aktivitas admin ({auditLogs.length})
            </h2>
            <div className="mt-3 max-h-[460px] divide-y divide-[#e4dfd8] overflow-y-auto pr-1">
              {auditLogs.map((log) => (
                <div key={log.id} className="py-2.5 first:pt-1 last:pb-0">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#a4343f]">
                      {log.action}
                    </span>
                    <span className="font-mono text-[11px] text-[#667085] tabular-nums">
                      {log.timestamp}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-[#161b26]">
                    {log.detail}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#667085]">
                    Aktor: {log.actor}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
