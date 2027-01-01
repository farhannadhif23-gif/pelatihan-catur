"use client";

import React, {
  startTransition,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import {
  BarChart3,
  BookOpen,
  Bot,
  Brain,
  Compass,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  MessageSquare,
  ShieldCheck,
  Target,
  User,
  UserCheck,
  Volume2,
  VolumeX,
} from "lucide-react";
import type { IncomingGameForReview } from "@/components/GameReviewView";
import type { SessionUser } from "@/lib/auth";
import { Button } from "@/components/ui/Button";
import { Logo } from "@/components/ui/Logo";
import { SsciProvider, useSsci, useSsciSyncStatus } from "@/lib/store";
import type { WorkspaceSnapshotPayload } from "@/lib/workspace-snapshot";
import type { Lesson, PuzzleTheme } from "@/types/ssci";

function ViewLoadingCard({ label }: { label: string }) {
  return (
    <div
      aria-busy="true"
      aria-label={`Memuat ${label}`}
      className="space-y-4 rounded-xl border border-ssci-border bg-white p-6"
    >
      <div className="flex items-center justify-between gap-4">
        <div className="h-5 w-44 animate-pulse rounded bg-[var(--illust-efeae3)]" />
        <div className="h-4 w-24 animate-pulse rounded bg-[var(--illust-f4efe8)]" />
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="h-20 animate-pulse rounded-lg bg-ssci-canvas" />
        <div className="h-20 animate-pulse rounded-lg bg-ssci-canvas" />
        <div className="h-20 animate-pulse rounded-lg bg-ssci-canvas" />
      </div>
      <p className="text-xs font-medium text-ssci-subtle">Memuat {label}…</p>
    </div>
  );
}

// Subscribes to the save status on its own so a save re-renders this line, not the shell.
function SyncStatusBar() {
  const { syncStatus, retryWorkspaceSync } = useSsciSyncStatus();
  return (
    <>
      <div role="status" className="mb-3 min-h-5 text-sm text-ssci-muted">
        {syncStatus === "saving" && "Menyimpan progres…"}
        {syncStatus === "saved" && "Perubahan tersimpan."}
        {syncStatus === "error" && "Perubahan belum tersimpan di server."}
      </div>
      {syncStatus === "error" && (
        <button type="button" onClick={retryWorkspaceSync} className="mb-4 rounded-md border border-ssci-border-strong bg-white px-3 py-2 text-sm font-semibold text-ssci-ink">
          Coba Simpan Lagi
        </button>
      )}
    </>
  );
}

const loadAdminDashboard = () =>
  import("@/components/AdminDashboard").then((m) => ({
    default: m.AdminDashboard,
  }));
const loadCoachDashboard = () =>
  import("@/components/CoachDashboard").then((m) => ({
    default: m.CoachDashboard,
  }));
const loadStudentDashboard = () =>
  import("@/components/StudentDashboard").then((m) => ({
    default: m.StudentDashboard,
  }));
const loadLessonsView = () =>
  import("@/components/LessonsView").then((m) => ({
    default: m.LessonsView,
  }));
const loadPuzzlesView = () =>
  import("@/components/PuzzlesView").then((m) => ({
    default: m.PuzzlesView,
  }));
const loadPracticeBotView = () =>
  import("@/components/PracticeBotView").then((m) => ({
    default: m.PracticeBotView,
  }));
const loadGameReviewView = () =>
  import("@/components/GameReviewView").then((m) => ({
    default: m.GameReviewView,
  }));
const loadSrsReviewView = () =>
  import("@/components/SrsReviewView").then((m) => ({
    default: m.SrsReviewView,
  }));
const loadBoardVisionView = () =>
  import("@/components/BoardVisionView").then((m) => ({
    default: m.BoardVisionView,
  }));
const loadStudentProfileView = () =>
  import("@/components/StudentProfileView").then((m) => ({
    default: m.StudentProfileView,
  }));
const loadPlacementQuizModal = () =>
  import("@/components/PlacementQuizModal").then((m) => ({
    default: m.PlacementQuizModal,
  }));

const AdminDashboard = dynamic(loadAdminDashboard, {
  loading: () => <ViewLoadingCard label="Panel Admin Sekolah" />,
});
const CoachDashboard = dynamic(loadCoachDashboard, {
  loading: () => <ViewLoadingCard label="Coach LMS & Editor" />,
});
const StudentDashboard = dynamic(loadStudentDashboard, {
  loading: () => <ViewLoadingCard label="Beranda Siswa" />,
});
const LessonsView = dynamic(loadLessonsView, {
  loading: () => <ViewLoadingCard label="Materi Interaktif" />,
});
const PuzzlesView = dynamic(loadPuzzlesView, {
  loading: () => <ViewLoadingCard label="Latihan Teka-Teki" />,
});
const PracticeBotView = dynamic(loadPracticeBotView, {
  loading: () => <ViewLoadingCard label="Lawan Bot AI" />,
});
const GameReviewView = dynamic(loadGameReviewView, {
  loading: () => <ViewLoadingCard label="Analisis Partai" />,
});
const SrsReviewView = dynamic(loadSrsReviewView, {
  loading: () => <ViewLoadingCard label="Latihan Ulang SRS" />,
});
const BoardVisionView = dynamic(loadBoardVisionView, {
  loading: () => <ViewLoadingCard label="Visi Papan" />,
});
const StudentProfileView = dynamic(loadStudentProfileView, {
  loading: () => <ViewLoadingCard label="Profil & Rapor" />,
});
const PlacementQuizModal = dynamic(loadPlacementQuizModal);

export type StudentTab =
  | "home"
  | "lessons"
  | "puzzles"
  | "practice"
  | "review"
  | "srs"
  | "vision"
  | "profile";
export type PortalView = "admin" | "coach" | "student";
const PORTAL_TITLES: Record<PortalView, string> = {
  admin: "Panel Admin — SSCI Learn",
  coach: "Coach LMS — SSCI Learn",
  student: "Portal Siswa — SSCI Learn",
};

const VALID_TABS: StudentTab[] = [
  "home",
  "lessons",
  "puzzles",
  "practice",
  "review",
  "srs",
  "vision",
  "profile",
];

interface AppShellProps {
  sessionUser: SessionUser;
  initialPortal?: PortalView;
  initialTab?: StudentTab;
  initialLessonId?: string | null;
  initialPuzzleId?: string | null;
  initialWorkspace?: WorkspaceSnapshotPayload | null;
}

export function AppShell(props: AppShellProps) {
  const { id, role, studentId } = props.sessionUser;
  const session = useMemo(() => ({ id, role, studentId }), [id, role, studentId]);
  return (
    <SsciProvider
      key={id}
      initialSession={session}
      initialWorkspace={props.initialWorkspace ?? null}
    >
      <PortalShell {...props} />
    </SsciProvider>
  );
}

function PortalShell({
  sessionUser,
  initialPortal,
  initialTab,
  initialLessonId,
  initialPuzzleId,
  initialWorkspace,
}: AppShellProps) {
  const router = useRouter();
  const isAdmin = sessionUser.role === "admin";
  const isStaff = isAdmin;

  const {
    students,
    activeStudent,
    workspaceReady,
    workspaceLoadFailed,
    retryWorkspaceLoad,
    setActiveStudentId,
    setRole,
    soundMuted,
    ttsEnabled,
    boardTheme,
    toggleSoundMuted,
    toggleTtsEnabled,
    completePlacementQuiz,
  } = useSsci();

  const defaultPortal: PortalView = initialPortal
    ? isAdmin
      ? initialPortal
      : "student"
    : isAdmin
    ? "admin"
    : "student";

  const [portalView, setPortalViewState] = useState<PortalView>(defaultPortal);
  const [activeTab, setActiveTabState] = useState<StudentTab>(
    initialTab && VALID_TABS.includes(initialTab) ? initialTab : "home"
  );
  const [deepLessonId, setDeepLessonId] = useState<string | null>(
    initialLessonId ?? null
  );
  const [deepLessonTrack, setDeepLessonTrack] = useState<
    Lesson["track"] | null
  >(null);
  const [deepPuzzleTheme, setDeepPuzzleTheme] = useState<PuzzleTheme | null>(
    null
  );
  const [deepPuzzleId, setDeepPuzzleId] = useState<string | null>(
    initialPuzzleId ?? null
  );
  const [deepDrillId, setDeepDrillId] = useState<string | null>(null);
  const [incomingReviewGame, setIncomingReviewGame] =
    useState<IncomingGameForReview | null>(null);
  const [srsDueCount, setSrsDueCount] = useState(
    () => initialWorkspace?.srsDueCount ?? 0
  );
  const [placementOpen, setPlacementOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const effectiveView: PortalView = isAdmin ? portalView : "student";
  const [portalAnnouncement, setPortalAnnouncement] = useState("");
  const previousView = useRef(effectiveView);
  useEffect(() => {
    document.title = PORTAL_TITLES[effectiveView];
    if (previousView.current !== effectiveView) {
      setPortalAnnouncement(document.title);
      previousView.current = effectiveView;
    }
  }, [effectiveView]);
  const lastSrsFetchRef = useRef<{ studentId: string; at: number }>({
    studentId: initialWorkspace ? activeStudent.id : "",
    at: initialWorkspace ? Date.now() : 0,
  });

  // Track mounted state ONLY for stateful live-session views (practice game & PGN review)
  const [keepMountedSessions, setKeepMountedSessions] = useState<{
    practice: boolean;
    review: boolean;
  }>(() => ({
    practice: defaultPortal === "student" && initialTab === "practice",
    review: defaultPortal === "student" && initialTab === "review",
  }));

  useEffect(() => {
    if (effectiveView !== "student") return;
    if (activeTab === "practice" && !keepMountedSessions.practice) {
      setKeepMountedSessions((prev) => ({ ...prev, practice: true }));
    } else if (activeTab === "review" && !keepMountedSessions.review) {
      setKeepMountedSessions((prev) => ({ ...prev, review: true }));
    }
  }, [effectiveView, activeTab, keepMountedSessions.practice, keepMountedSessions.review]);

  // Idle background pre-warming of most likely sibling tab chunks after mount
  useEffect(() => {
    const warm = () => {
      if (isAdmin) {
        void loadCoachDashboard();
        void loadStudentDashboard();
      } else {
        void loadLessonsView();
        void loadPuzzlesView();
        void loadPracticeBotView();
      }
    };
    const w = window as unknown as {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof w.requestIdleCallback === "function") {
      const idleId = w.requestIdleCallback(warm, { timeout: 1500 });
      return () => w.cancelIdleCallback?.(idleId);
    }
    const timer = window.setTimeout(warm, 900);
    return () => window.clearTimeout(timer);
  }, [isAdmin]);

  const preloadTab = useCallback((tab: StudentTab) => {
    switch (tab) {
      case "home":
        void loadStudentDashboard();
        break;
      case "lessons":
        void loadLessonsView();
        break;
      case "puzzles":
        void loadPuzzlesView();
        break;
      case "practice":
        void loadPracticeBotView();
        break;
      case "review":
        void loadGameReviewView();
        break;
      case "srs":
        void loadSrsReviewView();
        break;
      case "vision":
        void loadBoardVisionView();
        break;
      case "profile":
        void loadStudentProfileView();
        break;
    }
  }, []);

  const preloadPortal = useCallback(
    (portal: PortalView) => {
      if (portal === "admin") {
        void loadAdminDashboard();
      } else if (portal === "coach") {
        void loadCoachDashboard();
      } else {
        preloadTab(activeTab);
      }
    },
    [activeTab, preloadTab]
  );

  // Sync query params with browser history so Refresh, Back/Forward & shared deep links work!
  const pushUrlState = useCallback(
    (nextPortal: PortalView, nextTab: StudentTab, extra?: Record<string, string | null>) => {
      if (typeof window === "undefined") return;
      const targetPath =
        nextPortal === "admin"
          ? "/admin"
          : nextPortal === "coach"
          ? "/coach"
          : "/learn";
      const params = new URLSearchParams();
      if (nextPortal === "student" && nextTab !== "home") {
        params.set("tab", nextTab);
      }
      if (extra) {
        for (const [k, v] of Object.entries(extra)) {
          if (v) params.set(k, v);
        }
      }
      const qs = params.toString();
      const nextUrl = qs ? `${targetPath}?${qs}` : targetPath;
      document.title = PORTAL_TITLES[nextPortal];
      if (window.location.pathname + window.location.search !== nextUrl) {
        window.history.pushState({ portal: nextPortal, tab: nextTab }, "", nextUrl);
      }
    },
    []
  );

  const setPortalView = useCallback(
    (next: PortalView) => {
      startTransition(() => {
        setPortalViewState(next);
      });
      pushUrlState(next, activeTab);
    },
    [activeTab, pushUrlState]
  );

  const setActiveTab = useCallback(
    (next: StudentTab, extra?: Record<string, string | null>) => {
      startTransition(() => {
        setActiveTabState(next);
      });
      pushUrlState("student", next, extra);
    },
    [pushUrlState]
  );

  const handleOpenCoachLms = useCallback(() => setPortalView("coach"), [setPortalView]);
  const handleOpenLesson = useCallback(
    (lessonId: string) => {
      setDeepLessonTrack(null);
      setDeepLessonId(lessonId);
      setActiveTab("lessons", { lesson: lessonId });
    },
    [setActiveTab]
  );
  const handleOpenLessonTrack = useCallback(
    (track: Lesson["track"]) => {
      setDeepLessonId(null);
      setDeepLessonTrack(track);
      setActiveTab("lessons");
    },
    [setActiveTab]
  );
  const handleOpenPuzzleTheme = useCallback(
    (theme?: PuzzleTheme) => {
      setDeepPuzzleId(null);
      setDeepPuzzleTheme(theme ?? null);
      setActiveTab("puzzles");
    },
    [setActiveTab]
  );
  const handleOpenPuzzleById = useCallback(
    (puzzleId: string) => {
      setDeepPuzzleTheme(null);
      setDeepPuzzleId(puzzleId);
      setActiveTab("puzzles", { puzzle: puzzleId });
    },
    [setActiveTab]
  );
  const handleOpenDrill = useCallback(
    (drillId?: string) => {
      setDeepDrillId(drillId ?? null);
      setActiveTab("practice");
    },
    [setActiveTab]
  );
  const handleOpenPlacement = useCallback(() => setPlacementOpen(true), []);
  const handleNavigateTab = useCallback(
    (tab: StudentTab) => setActiveTab(tab),
    [setActiveTab]
  );
  const handleClearLessonInitial = useCallback(() => {
    setDeepLessonId(null);
    setDeepLessonTrack(null);
  }, []);
  const handleClearPuzzleInitial = useCallback(() => {
    setDeepPuzzleTheme(null);
    setDeepPuzzleId(null);
  }, []);
  const handleClearDrillInitial = useCallback(() => setDeepDrillId(null), []);
  const handleClearIncoming = useCallback(() => setIncomingReviewGame(null), []);
  const handleOpenSrs = useCallback(() => setActiveTab("srs"), [setActiveTab]);
  const handleAnalyzeGame = useCallback(
    (game: IncomingGameForReview) => {
      setIncomingReviewGame(game);
      setActiveTab("review");
    },
    [setActiveTab]
  );

  // Read URL query on mount & listen for Back/Forward navigation
  useEffect(() => {
    function syncFromLocation() {
      const path = window.location.pathname;
      const params = new URLSearchParams(window.location.search);
      const viewParam = params.get("view") as PortalView | null;
      const tabParam = params.get("tab") as StudentTab | null;
      const lessonParam = params.get("lesson");
      const puzzleParam = params.get("puzzle");

      if ((path === "/admin" || viewParam === "admin") && isAdmin) {
        document.title = PORTAL_TITLES.admin;
        setPortalViewState("admin");
      } else if ((path === "/coach" || viewParam === "coach") && isStaff) {
        document.title = PORTAL_TITLES.coach;
        setPortalViewState("coach");
      } else if (path === "/learn" || viewParam === "student") {
        document.title = PORTAL_TITLES.student;
        setPortalViewState("student");
      }

      const requestedTab = tabParam && VALID_TABS.includes(tabParam) ? tabParam : "home";
      setActiveTabState(puzzleParam ? "puzzles" : lessonParam ? "lessons" : requestedTab);
      setDeepLessonId(lessonParam);
      setDeepPuzzleId(puzzleParam);
      setDeepLessonTrack(null);
      setDeepPuzzleTheme(null);
      setDeepDrillId(null);
    }

    syncFromLocation();
    window.addEventListener("popstate", syncFromLocation, true);
    return () => window.removeEventListener("popstate", syncFromLocation, true);
  }, [isAdmin, isStaff]);

  // Fetch student's live SRS due count badge (throttled across fast tab switches)
  useEffect(() => {
    if (!activeStudent.id) return;
    const now = Date.now();
    const isRelevantTab = activeTab === "home" || activeTab === "srs";
    const sameStudent = lastSrsFetchRef.current.studentId === activeStudent.id;
    const recentlyFetched = now - lastSrsFetchRef.current.at < 15_000;
    if (sameStudent && (!isRelevantTab || recentlyFetched)) {
      return;
    }
    lastSrsFetchRef.current = { studentId: activeStudent.id, at: now };
    fetch(`/api/srs/due?studentId=${encodeURIComponent(activeStudent.id)}`, {
      cache: "no-store",
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { stats?: { due?: number } } | null) => {
        if (data?.stats && typeof data.stats.due === "number") {
          setSrsDueCount(data.stats.due);
        }
      })
      .catch(() => {});
  }, [activeStudent.id, activeTab]);

  // Strictly enforce RBAC identity (2 roles: student & admin)
  useEffect(() => {
    if (!isAdmin) {
      setRole("student");
      if (sessionUser.studentId) {
        setActiveStudentId(sessionUser.studentId);
      }
    } else {
      setRole(effectiveView === "student" ? "student" : "admin");
    }
  }, [isAdmin, sessionUser.studentId, effectiveView, setActiveStudentId, setRole]);

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } finally {
      try {
        window.localStorage.removeItem("ssci_learn_state_v5");
      } catch {
        // ignore storage errors
      }
      router.replace("/");
      router.refresh();
    }
  }

  const learnNavItems: {
    id: StudentTab;
    label: string;
    icon: React.ReactNode;
    badge?: number;
  }[] = [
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
      label: "Taktik & Rush",
      icon: <Target className="h-4 w-4 shrink-0" />,
    },
    {
      id: "srs",
      label: "Latihan Ulang",
      icon: <Brain className="h-4 w-4 shrink-0" />,
      badge: srsDueCount > 0 ? srsDueCount : undefined,
    },
    {
      id: "vision",
      label: "Visi Papan",
      icon: <Compass className="h-4 w-4 shrink-0" />,
    },
  ];

  const playNavItems: {
    id: StudentTab;
    label: string;
    icon: React.ReactNode;
  }[] = [
    {
      id: "practice",
      label: "Lawan Bot",
      icon: <Bot className="h-4 w-4 shrink-0" />,
    },
    {
      id: "review",
      label: "Analisis Partai",
      icon: <BarChart3 className="h-4 w-4 shrink-0" />,
    },
    {
      id: "profile",
      label: "Profil & Rapor",
      icon: <User className="h-4 w-4 shrink-0" />,
    },
  ];

  const isLatihanGroup =
    activeTab === "puzzles" || activeTab === "srs" || activeTab === "vision";
  const isPlayGroup = activeTab === "practice" || activeTab === "review";

  const roleBadgeLabel = isAdmin ? "Admin Sekolah" : "Siswa SSCI";

  return (
    <div className="flex min-h-screen flex-col bg-ssci-bg text-ssci-ink lg:flex-row">
      <a
        href="#konten-utama"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-white focus:px-3 focus:py-2 focus:text-sm focus:font-semibold"
      >
        Lewati ke konten
      </a>
      <span className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {portalAnnouncement}
      </span>
      {/* Sidebar Desktop */}
      <aside className="hidden w-64 shrink-0 flex-col justify-between border-r border-ssci-border bg-white px-4 py-6 lg:sticky lg:top-0 lg:flex lg:h-screen lg:overflow-y-auto">
        <div>
          <div className="flex items-center gap-2.5 px-2">
            <Logo size={36} />
            <div className="min-w-0">
              <p className="font-display text-base font-extrabold leading-tight text-ssci-ink">
                SSCI Learn
              </p>
              <p className="truncate text-xs text-ssci-subtle">
                Sekolah Satya Catur
              </p>
            </div>
          </div>

          {isStaff && (
            <div className="mt-6">
              <p className="mb-1.5 px-2.5 text-xs font-semibold text-ssci-subtle">
                Ruang kerja staf
              </p>
              <div className="space-y-0.5">
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => setPortalView("admin")}
                    onPointerDown={() => preloadPortal("admin")}
                    onMouseEnter={() => preloadPortal("admin")}
                    onFocus={() => preloadPortal("admin")}
                    aria-current={effectiveView === "admin" ? "page" : undefined}
                    className={`flex w-full items-center gap-2.5 rounded-md border-l-[3px] px-2.5 py-2 text-sm font-semibold transition-colors ${
                      effectiveView === "admin"
                        ? "border-ssci-rose bg-ssci-rose-soft text-ssci-rose-ink"
                        : "border-transparent text-ssci-muted hover:bg-ssci-subtle-bg hover:text-ssci-ink"
                    }`}
                  >
                    <ShieldCheck className="h-4 w-4 shrink-0" />
                    Panel Admin Sekolah
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setPortalView("coach")}
                  onPointerDown={() => preloadPortal("coach")}
                  onMouseEnter={() => preloadPortal("coach")}
                  onFocus={() => preloadPortal("coach")}
                  aria-current={effectiveView === "coach" ? "page" : undefined}
                  className={`flex w-full items-center gap-2.5 rounded-md border-l-[3px] px-2.5 py-2 text-sm font-semibold transition-colors ${
                    effectiveView === "coach"
                      ? "border-ssci-rose bg-ssci-rose-soft text-ssci-rose-ink"
                      : "border-transparent text-ssci-muted hover:bg-ssci-subtle-bg hover:text-ssci-ink"
                  }`}
                >
                  <UserCheck className="h-4 w-4 shrink-0" />
                  Coach LMS &amp; Editor
                </button>
                <button
                  type="button"
                  onClick={() => setPortalView("student")}
                  onPointerDown={() => preloadPortal("student")}
                  onMouseEnter={() => preloadPortal("student")}
                  onFocus={() => preloadPortal("student")}
                  aria-current={effectiveView === "student" ? "page" : undefined}
                  className={`flex w-full items-center gap-2.5 rounded-md border-l-[3px] px-2.5 py-2 text-sm font-semibold transition-colors ${
                    effectiveView === "student"
                      ? "border-ssci-rose bg-ssci-rose-soft text-ssci-rose-ink"
                      : "border-transparent text-ssci-muted hover:bg-ssci-subtle-bg hover:text-ssci-ink"
                  }`}
                >
                  <GraduationCap className="h-4 w-4 shrink-0" />
                  Pratinjau Portal Siswa
                </button>
              </div>
            </div>
          )}

          {effectiveView === "student" && (
            <nav className="mt-6 space-y-5" aria-label="Navigasi Utama Murid">
              <div>
                <p className="mb-1.5 px-2.5 text-xs font-semibold text-ssci-subtle">
                  Belajar
                </p>
                <div className="space-y-0.5">
                  {learnNavItems.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveTab(item.id)}
                      onPointerDown={() => preloadTab(item.id)}
                      onMouseEnter={() => preloadTab(item.id)}
                      onFocus={() => preloadTab(item.id)}
                      aria-current={activeTab === item.id ? "page" : undefined}
                      className={`flex w-full items-center gap-2.5 rounded-md border-l-[3px] px-2.5 py-2 text-sm font-semibold transition-colors ${
                        activeTab === item.id
                          ? "border-ssci-rose bg-ssci-rose-soft text-ssci-rose-ink"
                          : "border-transparent text-ssci-muted hover:bg-ssci-subtle-bg hover:text-ssci-ink"
                      }`}
                    >
                      {item.icon}
                      <span className="flex-1 text-left">{item.label}</span>
                      {item.badge !== undefined && (
                        <span className="rounded-full bg-ssci-rose px-2 py-0.5 text-xs font-bold text-white tabular-nums">
                          {item.badge}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <p className="mb-1.5 px-2.5 text-xs font-semibold text-ssci-subtle">
                  Bertanding &amp; Akun
                </p>
                <div className="space-y-0.5">
                  {playNavItems.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveTab(item.id)}
                      onPointerDown={() => preloadTab(item.id)}
                      onMouseEnter={() => preloadTab(item.id)}
                      onFocus={() => preloadTab(item.id)}
                      aria-current={activeTab === item.id ? "page" : undefined}
                      className={`flex w-full items-center gap-2.5 rounded-md border-l-[3px] px-2.5 py-2 text-sm font-semibold transition-colors ${
                        activeTab === item.id
                          ? "border-ssci-rose bg-ssci-rose-soft text-ssci-rose-ink"
                          : "border-transparent text-ssci-muted hover:bg-ssci-subtle-bg hover:text-ssci-ink"
                      }`}
                    >
                      {item.icon}
                      <span className="flex-1 text-left">{item.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            </nav>
          )}
        </div>

        <div className="mt-6 space-y-3 border-t border-ssci-border pt-4">
          {isStaff && effectiveView === "student" && (
            <div>
              <label
                htmlFor="preview-student-select"
                className="mb-1 block text-xs font-semibold text-ssci-muted"
              >
                Pratinjau sebagai siswa
              </label>
              <select
                id="preview-student-select"
                value={activeStudent.id}
                onChange={(e) => setActiveStudentId(e.target.value)}
                className="w-full rounded-md border border-ssci-border-strong bg-white px-2.5 py-2 text-sm font-medium text-ssci-ink"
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
            <p className="truncate text-sm font-bold text-ssci-ink">
              {sessionUser.name}
            </p>
            <p className="truncate text-xs text-ssci-subtle">
              {roleBadgeLabel} · @{sessionUser.username}
            </p>
          </div>

          <div className="space-y-1.5">
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={toggleSoundMuted}
                aria-pressed={!soundMuted}
                title="Efek suara papan"
                className="flex items-center justify-center gap-1.5 rounded-md border border-ssci-border-strong bg-white py-2 text-xs font-semibold text-ssci-ink transition-colors hover:bg-ssci-subtle-bg"
              >
                {soundMuted ? (
                  <VolumeX className="h-3.5 w-3.5 text-ssci-subtle" />
                ) : (
                  <Volume2 className="h-3.5 w-3.5 text-ssci-rose" />
                )}
                SFX {soundMuted ? "Off" : "On"}
              </button>
              <button
                type="button"
                onClick={toggleTtsEnabled}
                aria-pressed={ttsEnabled}
                title="Suara pembaca Bahasa Indonesia (TTS)"
                className="flex items-center justify-center gap-1.5 rounded-md border border-ssci-border-strong bg-white py-2 text-xs font-semibold text-ssci-ink transition-colors hover:bg-ssci-subtle-bg"
              >
                <MessageSquare
                  className={`h-3.5 w-3.5 ${
                    ttsEnabled ? "text-ssci-rose" : "text-ssci-subtle"
                  }`}
                />
                TTS {ttsEnabled ? "On" : "Off"}
              </button>
            </div>

            <button
              type="button"
              onClick={handleLogout}
              disabled={loggingOut}
              className="flex w-full items-center justify-center gap-2 rounded-md border border-ssci-border-strong bg-white py-2 text-xs font-semibold text-ssci-rose-ink transition-colors hover:bg-ssci-rose-soft disabled:opacity-60"
            >
              <LogOut className="h-4 w-4" />
              {loggingOut ? "Keluar..." : "Keluar Akun"}
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Top Header */}
      <header className="sticky top-0 z-30 border-b border-ssci-border bg-white px-4 py-3 lg:hidden">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <Logo size={32} alt="Logo SSCI" />
            <div className="min-w-0">
              <p className="truncate text-sm font-bold leading-tight text-ssci-ink">
                {sessionUser.name.split(" ")[0]}
              </p>
              <p className="truncate text-xs text-ssci-subtle">{roleBadgeLabel}</p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {isStaff && (
              <select
                value={effectiveView}
                onChange={(e) => setPortalView(e.target.value as PortalView)}
                className="rounded-md border border-ssci-border-strong bg-white px-2 py-1.5 text-xs font-semibold text-ssci-ink"
                aria-label="Pilih tampilan portal"
              >
                {isAdmin && <option value="admin">Admin</option>}
                <option value="coach">LMS Kelas</option>
                <option value="student">Pratinjau Siswa</option>
              </select>
            )}
            <button
              type="button"
              onClick={toggleSoundMuted}
              className="flex h-10 w-10 items-center justify-center rounded-md border border-ssci-border-strong bg-white text-ssci-muted"
              aria-label={soundMuted ? "Aktifkan suara papan" : "Bisukan suara papan"}
            >
              {soundMuted ? (
                <VolumeX className="h-4 w-4" />
              ) : (
                <Volume2 className="h-4 w-4 text-ssci-rose" />
              )}
            </button>
            <button
              type="button"
              onClick={handleLogout}
              disabled={loggingOut}
              className="flex h-10 w-10 items-center justify-center rounded-md bg-ssci-rose text-white"
              aria-label="Keluar Akun"
              title="Keluar Akun"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Mobile staff student preview switcher */}
        {isStaff && effectiveView === "student" && (
          <div className="mt-2 flex items-center gap-2 border-t border-ssci-border pt-2">
            <label
              htmlFor="mobile-preview-student"
              className="shrink-0 text-xs font-semibold text-ssci-muted"
            >
              Siswa:
            </label>
            <select
              id="mobile-preview-student"
              value={activeStudent.id}
              onChange={(e) => setActiveStudentId(e.target.value)}
              className="w-full rounded-md border border-ssci-border-strong bg-ssci-canvas px-2.5 py-1.5 text-xs font-semibold text-ssci-ink"
            >
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.age} thn)
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Mobile sub-tab switcher pills for grouped bottom tabs */}
        {effectiveView === "student" && isLatihanGroup && (
          <div className="mt-2.5 flex gap-1.5 border-t border-ssci-border pt-2.5">
            {(
              [
                { id: "puzzles", label: "Taktik & Rush" },
                {
                  id: "srs",
                  label:
                    srsDueCount > 0 ? `Ulang SRS (${srsDueCount})` : "Ulang SRS",
                },
                { id: "vision", label: "Visi Papan" },
              ] as const
            ).map((sub) => (
              <button
                key={sub.id}
                type="button"
                aria-pressed={activeTab === sub.id}
                onClick={() => setActiveTab(sub.id)}
                onPointerDown={() => preloadTab(sub.id)}
                onTouchStart={() => preloadTab(sub.id)}
                className={`min-h-11 flex-1 rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                  activeTab === sub.id
                    ? "bg-ssci-rose text-white"
                    : "border border-ssci-border bg-ssci-canvas text-ssci-muted"
                }`}
              >
                {sub.label}
              </button>
            ))}
          </div>
        )}

        {effectiveView === "student" && isPlayGroup && (
          <div className="mt-2.5 flex gap-1.5 border-t border-ssci-border pt-2.5">
            {(
              [
                { id: "practice", label: "Lawan Bot" },
                { id: "review", label: "Analisis Partai (PGN)" },
              ] as const
            ).map((sub) => (
              <button
                key={sub.id}
                type="button"
                aria-pressed={activeTab === sub.id}
                onClick={() => setActiveTab(sub.id)}
                onPointerDown={() => preloadTab(sub.id)}
                onTouchStart={() => preloadTab(sub.id)}
                className={`min-h-11 flex-1 rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                  activeTab === sub.id
                    ? "bg-ssci-rose text-white"
                    : "border border-ssci-border bg-ssci-canvas text-ssci-muted"
                }`}
              >
                {sub.label}
              </button>
            ))}
          </div>
        )}
      </header>

      {/* Main Content Area */}
      <main id="konten-utama" className="flex-1 px-4 py-6 pb-24 sm:px-6 lg:px-9 lg:py-8 lg:pb-12">
        <div className="mx-auto max-w-6xl">
          <SyncStatusBar />
          {!workspaceReady ? (
            workspaceLoadFailed ? (
              <div className="rounded-xl border border-ssci-border bg-white p-5">
                <p role="alert">Data portal belum berhasil dimuat.</p>
                <button type="button" onClick={retryWorkspaceLoad} className="mt-3 rounded-md bg-ssci-rose-hover px-4 py-2 text-sm font-semibold text-white">Muat Ulang Data</button>
              </div>
            ) : <ViewLoadingCard label="data portal" />
          ) : <>
          {isAdmin && effectiveView === "student" && (
            <div className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-950">
              <span>
                <strong>Mode Pratinjau Admin</strong> — sedang melihat Portal
                Siswa sebagai <strong>{activeStudent.name}</strong>.
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPortalView("coach")}
                  onMouseEnter={() => preloadPortal("coach")}
                  className="rounded-md border border-amber-300 bg-white px-2.5 py-1 font-semibold text-amber-950 hover:bg-amber-100"
                >
                  LMS Kelas
                </button>
                <Button
                  onClick={() => setPortalView("admin")}
                  onMouseEnter={() => preloadPortal("admin")}
                >
                  Kembali ke Panel Admin
                </Button>
              </div>
            </div>
          )}
          {effectiveView === "admin" && (
            <AdminDashboard
              sessionUser={sessionUser}
              onOpenCoachLms={handleOpenCoachLms}
            />
          )}
          {effectiveView === "coach" && (
            <CoachDashboard sessionUserName={sessionUser.name} />
          )}
          {effectiveView === "student" && activeTab === "home" && (
            <StudentDashboard
              srsDueCount={srsDueCount}
              onOpenLesson={handleOpenLesson}
              onOpenLessonTrack={handleOpenLessonTrack}
              onOpenPuzzleTheme={handleOpenPuzzleTheme}
              onOpenPuzzleById={handleOpenPuzzleById}
              onOpenDrill={handleOpenDrill}
              onOpenPlacement={handleOpenPlacement}
              onNavigate={handleNavigateTab}
            />
          )}
          {effectiveView === "student" && activeTab === "lessons" && (
            <LessonsView
              initialLessonId={deepLessonId}
              initialTrack={deepLessonTrack}
              onClearInitial={handleClearLessonInitial}
            />
          )}
          {effectiveView === "student" && activeTab === "puzzles" && (
            <PuzzlesView
              initialTheme={deepPuzzleTheme}
              initialPuzzleId={deepPuzzleId}
              onClearInitial={handleClearPuzzleInitial}
            />
          )}
          {keepMountedSessions.review && (
            <div
              className={
                effectiveView === "student" && activeTab === "review"
                  ? "block"
                  : "hidden"
              }
            >
              <GameReviewView
                incomingGame={incomingReviewGame}
                onClearIncoming={handleClearIncoming}
                onOpenSrs={handleOpenSrs}
                active={effectiveView === "student" && activeTab === "review"}
              />
            </div>
          )}
          {effectiveView === "student" && activeTab === "srs" && (
            <SrsReviewView
              onDueCountChange={setSrsDueCount}
              onNavigate={handleNavigateTab}
            />
          )}
          {effectiveView === "student" && activeTab === "vision" && (
            <BoardVisionView />
          )}
          {effectiveView === "student" && activeTab === "profile" && (
            <StudentProfileView
              username={
                !isStaff ? sessionUser.username : activeStudent.username
              }
              isOwnAccount={
                !isStaff || sessionUser.studentId === activeStudent.id
              }
              onStartPlacement={handleOpenPlacement}
            />
          )}
          {keepMountedSessions.practice && (
            <div
              className={
                effectiveView === "student" && activeTab === "practice"
                  ? "block"
                  : "hidden"
              }
            >
              <PracticeBotView
                initialDrillId={deepDrillId}
                onClearInitial={handleClearDrillInitial}
                onAnalyzeGame={handleAnalyzeGame}
              />
            </div>
          )}
          </>}
        </div>
      </main>

      {/* Mobile Bottom Navigation — tepat 5 tab bersih tanpa scroll samping */}
      {effectiveView === "student" && (
        <nav
          aria-label="Navigasi bawah mobile"
          className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-ssci-border bg-white lg:hidden"
        >
          {(
            [
              {
                id: "home",
                label: "Beranda",
                preloadTabId: "home" as StudentTab,
                active: activeTab === "home",
                icon: <LayoutDashboard className="h-4 w-4" />,
                onClick: () => setActiveTab("home"),
              },
              {
                id: "lessons",
                label: "Materi",
                preloadTabId: "lessons" as StudentTab,
                active: activeTab === "lessons",
                icon: <BookOpen className="h-4 w-4" />,
                onClick: () => setActiveTab("lessons"),
              },
              {
                id: "latihan",
                label: "Latihan",
                preloadTabId: (isLatihanGroup ? activeTab : "puzzles") as StudentTab,
                active: isLatihanGroup,
                icon: <Target className="h-4 w-4" />,
                badge: srsDueCount > 0 ? srsDueCount : undefined,
                onClick: () =>
                  setActiveTab(isLatihanGroup ? activeTab : "puzzles"),
              },
              {
                id: "bot",
                label: "Main Bot",
                preloadTabId: (isPlayGroup ? activeTab : "practice") as StudentTab,
                active: isPlayGroup,
                icon: <Bot className="h-4 w-4" />,
                onClick: () =>
                  setActiveTab(isPlayGroup ? activeTab : "practice"),
              },
              {
                id: "profile",
                label: "Profil",
                preloadTabId: "profile" as StudentTab,
                active: activeTab === "profile",
                icon: <User className="h-4 w-4" />,
                onClick: () => setActiveTab("profile"),
              },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={item.onClick}
              onPointerDown={() => preloadTab(item.preloadTabId)}
              onTouchStart={() => preloadTab(item.preloadTabId)}
              aria-current={item.active ? "page" : undefined}
              className={`relative flex min-h-[54px] flex-col items-center justify-center gap-0.5 px-1 text-xs font-semibold transition-colors ${
                item.active
                  ? "text-ssci-rose-ink"
                  : "text-ssci-muted hover:text-ssci-ink"
              }`}
            >
              {item.icon}
              <span className="truncate max-w-full">{item.label}</span>
              {"badge" in item && item.badge !== undefined && (
                <span className="absolute right-2 top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-ssci-rose px-1 text-xs font-bold leading-none text-white tabular-nums">
                  {item.badge > 9 ? "9+" : item.badge}
                </span>
              )}
            </button>
          ))}
        </nav>
      )}

      {workspaceReady && placementOpen && (
        <PlacementQuizModal
          open={placementOpen}
          boardTheme={boardTheme}
          soundMuted={soundMuted}
          onComplete={(rating) => {
            completePlacementQuiz(rating);
            setPlacementOpen(false);
          }}
          onSkip={() => {
            completePlacementQuiz(activeStudent.puzzleRating);
            setPlacementOpen(false);
          }}
          onDismiss={() => setPlacementOpen(false)}
        />
      )}
    </div>
  );
}
