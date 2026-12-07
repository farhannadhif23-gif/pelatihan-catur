"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  BookOpen,
  Bot,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  ShieldCheck,
  Target,
  UserCheck,
  Volume2,
  VolumeX,
} from "lucide-react";
import { AdminDashboard } from "@/components/AdminDashboard";
import { CoachDashboard } from "@/components/CoachDashboard";
import { LessonsView } from "@/components/LessonsView";
import { PracticeBotView } from "@/components/PracticeBotView";
import { PuzzlesView } from "@/components/PuzzlesView";
import { StudentDashboard } from "@/components/StudentDashboard";
import type { SessionUser } from "@/lib/auth";
import { useSsci } from "@/lib/store";
import type { PuzzleTheme } from "@/types/ssci";

type StudentTab = "home" | "lessons" | "puzzles" | "practice";
type PortalView = "admin" | "coach" | "student";

interface AppShellProps {
  sessionUser: SessionUser;
}

export function AppShell({ sessionUser }: AppShellProps) {
  const router = useRouter();
  const isAdmin = sessionUser.role === "admin";
  const isCoach = sessionUser.role === "coach";
  const isStaff = isAdmin || isCoach;

  const {
    students,
    activeStudent,
    setActiveStudentId,
    setRole,
    soundMuted,
    toggleSoundMuted,
  } = useSsci();

  const [portalView, setPortalView] = useState<PortalView>(
    isAdmin ? "admin" : isCoach ? "coach" : "student"
  );
  const [activeTab, setActiveTab] = useState<StudentTab>("home");
  const [deepLessonId, setDeepLessonId] = useState<string | null>(null);
  const [deepPuzzleTheme, setDeepPuzzleTheme] = useState<PuzzleTheme | null>(null);
  const [deepDrillId, setDeepDrillId] = useState<string | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);

  // Strictly enforce RBAC identity
  useEffect(() => {
    if (!isStaff) {
      setRole("student");
      if (sessionUser.studentId) {
        setActiveStudentId(sessionUser.studentId);
      }
    } else {
      setRole(portalView === "student" ? "student" : "coach");
    }
  }, [isStaff, sessionUser.studentId, portalView, setActiveStudentId, setRole]);

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } finally {
      router.replace("/");
      router.refresh();
    }
  }

  const effectiveView: PortalView = isAdmin
    ? portalView
    : isCoach
    ? portalView === "admin"
      ? "coach"
      : portalView
    : "student";

  const navItems: { id: StudentTab; label: string; icon: React.ReactNode }[] = [
    {
      id: "home",
      label: "Beranda",
      icon: <LayoutDashboard className="h-4 w-4 shrink-0" />,
    },
    {
      id: "lessons",
      label: "Materi",
      icon: <BookOpen className="h-4 w-4 shrink-0" />,
    },
    {
      id: "puzzles",
      label: "Taktik",
      icon: <Target className="h-4 w-4 shrink-0" />,
    },
    {
      id: "practice",
      label: "Lawan Bot",
      icon: <Bot className="h-4 w-4 shrink-0" />,
    },
  ];

  const roleBadgeLabel = isAdmin
    ? "Admin Sekolah"
    : isCoach
    ? "Pelatih SSCI"
    : "Siswa SSCI";

  return (
    <div className="flex min-h-screen flex-col bg-[#f7f5f2] text-[#161b26] lg:flex-row">
      {/* Sidebar Desktop — chrome tenang, navigasi datar dengan indikator aktif kiri */}
      <aside className="hidden w-64 shrink-0 flex-col justify-between border-r border-[#e4dfd8] bg-white px-4 py-6 lg:sticky lg:top-0 lg:flex lg:h-screen lg:overflow-y-auto">
        <div>
          <div className="flex items-center gap-2.5 px-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/ssci-logo.png"
              alt="Logo Sekolah Satya Catur Indonesia"
              className="h-9 w-9 shrink-0 object-contain"
            />
            <div className="min-w-0">
              <p className="font-display text-base font-extrabold leading-tight text-[#161b26]">
                SSCI Learn
              </p>
              <p className="truncate text-xs text-[#667085]">
                Sekolah Satya Catur
              </p>
            </div>
          </div>

          {isStaff && (
            <div className="mt-6">
              <p className="mb-1.5 px-2.5 text-xs font-semibold text-[#667085]">
                Ruang kerja staf
              </p>
              <div className="space-y-0.5">
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => setPortalView("admin")}
                    className={`flex w-full items-center gap-2.5 rounded-md border-l-[3px] px-2.5 py-2 text-sm font-semibold transition-colors ${
                      effectiveView === "admin"
                        ? "border-[#c04954] bg-[#fdf2f3] text-[#a4343f]"
                        : "border-transparent text-[#525b6c] hover:bg-[#f1ede8] hover:text-[#161b26]"
                    }`}
                  >
                    <ShieldCheck className="h-4 w-4 shrink-0" />
                    Panel Admin Sekolah
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setPortalView("coach")}
                  className={`flex w-full items-center gap-2.5 rounded-md border-l-[3px] px-2.5 py-2 text-sm font-semibold transition-colors ${
                    effectiveView === "coach"
                      ? "border-[#c04954] bg-[#fdf2f3] text-[#a4343f]"
                      : "border-transparent text-[#525b6c] hover:bg-[#f1ede8] hover:text-[#161b26]"
                  }`}
                >
                  <UserCheck className="h-4 w-4 shrink-0" />
                  Coach LMS & Editor
                </button>
                <button
                  type="button"
                  onClick={() => setPortalView("student")}
                  className={`flex w-full items-center gap-2.5 rounded-md border-l-[3px] px-2.5 py-2 text-sm font-semibold transition-colors ${
                    effectiveView === "student"
                      ? "border-[#c04954] bg-[#fdf2f3] text-[#a4343f]"
                      : "border-transparent text-[#525b6c] hover:bg-[#f1ede8] hover:text-[#161b26]"
                  }`}
                >
                  <GraduationCap className="h-4 w-4 shrink-0" />
                  Pratinjau Portal Siswa
                </button>
              </div>
            </div>
          )}

          {effectiveView === "student" && (
            <nav className="mt-6" aria-label="Navigasi Utama Murid">
              <p className="mb-1.5 px-2.5 text-xs font-semibold text-[#667085]">
                Latihan catur
              </p>
              <div className="space-y-0.5">
                {navItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveTab(item.id)}
                    aria-current={activeTab === item.id ? "page" : undefined}
                    className={`flex w-full items-center gap-2.5 rounded-md border-l-[3px] px-2.5 py-2 text-sm font-semibold transition-colors ${
                      activeTab === item.id
                        ? "border-[#c04954] bg-[#fdf2f3] text-[#a4343f]"
                        : "border-transparent text-[#525b6c] hover:bg-[#f1ede8] hover:text-[#161b26]"
                    }`}
                  >
                    {item.icon}
                    {item.label}
                  </button>
                ))}
              </div>
            </nav>
          )}
        </div>

        <div className="mt-6 space-y-3 border-t border-[#e4dfd8] pt-4">
          {isStaff && effectiveView === "student" && (
            <div>
              <label
                htmlFor="preview-student-select"
                className="mb-1 block text-xs font-semibold text-[#525b6c]"
              >
                Pratinjau sebagai siswa
              </label>
              <select
                id="preview-student-select"
                value={activeStudent.id}
                onChange={(e) => setActiveStudentId(e.target.value)}
                className="w-full rounded-md border border-[#cfc8be] bg-white px-2.5 py-2 text-sm font-medium text-[#161b26]"
              >
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.age} thn)
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="px-1">
            <p className="truncate text-sm font-bold text-[#161b26]">
              {sessionUser.name}
            </p>
            <p className="truncate text-xs text-[#667085]">
              {roleBadgeLabel} · @{sessionUser.username}
            </p>
          </div>

          <div className="space-y-1.5">
            <button
              type="button"
              onClick={toggleSoundMuted}
              aria-pressed={soundMuted}
              className="flex w-full items-center justify-center gap-2 rounded-md border border-[#cfc8be] bg-white py-2 text-xs font-semibold text-[#161b26] transition-colors hover:bg-[#f1ede8]"
            >
              {soundMuted ? (
                <>
                  <VolumeX className="h-4 w-4 text-[#525b6c]" />
                  Suara papan: Mati
                </>
              ) : (
                <>
                  <Volume2 className="h-4 w-4 text-[#525b6c]" />
                  Suara papan: Aktif
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleLogout}
              disabled={loggingOut}
              className="flex w-full items-center justify-center gap-2 rounded-md border border-[#cfc8be] bg-white py-2 text-xs font-semibold text-[#a4343f] transition-colors hover:bg-[#fdf2f3] disabled:opacity-60"
            >
              <LogOut className="h-4 w-4" />
              {loggingOut ? "Keluar..." : "Keluar Akun"}
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Top Header */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-[#e4dfd8] bg-white px-4 py-3 lg:hidden">
        <div className="flex items-center gap-2.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/ssci-logo.png"
            alt="Logo SSCI"
            className="h-8 w-8 object-contain"
          />
          <div>
            <p className="text-sm font-bold leading-tight text-[#161b26]">
              {sessionUser.name.split(" ")[0]}
            </p>
            <p className="text-xs text-[#667085]">{roleBadgeLabel}</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {isStaff && (
            <select
              value={effectiveView}
              onChange={(e) => setPortalView(e.target.value as PortalView)}
              className="rounded-md border border-[#cfc8be] bg-white px-2.5 py-1.5 text-sm font-semibold text-[#161b26]"
              aria-label="Pilih tampilan portal"
            >
              {isAdmin && <option value="admin">Admin</option>}
              <option value="coach">Pelatih</option>
              <option value="student">Siswa</option>
            </select>
          )}
          <button
            type="button"
            onClick={toggleSoundMuted}
            className="flex h-10 w-10 items-center justify-center rounded-md border border-[#cfc8be] bg-white text-[#525b6c]"
            aria-label={soundMuted ? "Aktifkan suara papan" : "Bisukan suara papan"}
          >
            {soundMuted ? (
              <VolumeX className="h-4 w-4" />
            ) : (
              <Volume2 className="h-4 w-4" />
            )}
          </button>
          <button
            type="button"
            onClick={handleLogout}
            disabled={loggingOut}
            className="flex h-10 w-10 items-center justify-center rounded-md bg-[#c04954] text-white"
            aria-label="Keluar Akun"
            title="Keluar Akun"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 px-4 py-6 pb-24 sm:px-6 lg:px-9 lg:py-8 lg:pb-12">
        <div className="mx-auto max-w-6xl">
          {effectiveView === "admin" ? (
            <AdminDashboard
              sessionUser={sessionUser}
              onOpenCoachLms={() => setPortalView("coach")}
            />
          ) : effectiveView === "coach" ? (
            <CoachDashboard />
          ) : activeTab === "home" ? (
            <StudentDashboard
              onOpenLesson={(lessonId) => {
                setDeepLessonId(lessonId);
                setActiveTab("lessons");
              }}
              onOpenPuzzleTheme={(theme) => {
                setDeepPuzzleTheme(theme ?? null);
                setActiveTab("puzzles");
              }}
              onOpenDrill={(drillId) => {
                setDeepDrillId(drillId ?? null);
                setActiveTab("practice");
              }}
              onNavigate={(tab) => setActiveTab(tab)}
            />
          ) : activeTab === "lessons" ? (
            <LessonsView
              initialLessonId={deepLessonId}
              onClearInitial={() => setDeepLessonId(null)}
            />
          ) : activeTab === "puzzles" ? (
            <PuzzlesView
              initialTheme={deepPuzzleTheme}
              onClearInitial={() => setDeepPuzzleTheme(null)}
            />
          ) : (
            <PracticeBotView
              initialDrillId={deepDrillId}
              onClearInitial={() => setDeepDrillId(null)}
            />
          )}
        </div>
      </main>

      {/* Mobile Bottom Tab Bar */}
      {effectiveView === "student" && (
        <nav
          className="fixed bottom-0 left-0 right-0 z-30 grid grid-cols-4 border-t border-[#e4dfd8] bg-white px-2 py-1.5 lg:hidden"
          aria-label="Navigasi Mobile"
        >
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              aria-current={activeTab === item.id ? "page" : undefined}
              className={`flex min-h-[44px] flex-col items-center justify-center gap-1 rounded-md py-1 text-xs font-semibold transition-colors ${
                activeTab === item.id
                  ? "bg-[#fdf2f3] text-[#a4343f]"
                  : "text-[#525b6c]"
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
        </nav>
      )}
    </div>
  );
}
