import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { AppShell, type StudentTab } from "@/components/AppShell";
import { getServerSession } from "@/lib/auth";
import { portalDestination } from "@/lib/portal-destination";
import { buildWorkspaceSnapshotForSession } from "@/lib/workspace-snapshot";

export const metadata: Metadata = {
  title: "Portal Siswa",
};

export default async function LearnPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; lesson?: string; puzzle?: string }>;
}) {
  const [session, params] = await Promise.all([getServerSession(), searchParams]);
  if (!session) {
    const query = new URLSearchParams();
    for (const [name, value] of Object.entries(params)) {
      if (typeof value === "string") query.set(name, value);
    }
    redirect(`/login?${new URLSearchParams({ next: portalDestination(`/learn?${query}`, "student") })}`);
  }
  const initialWorkspace = await buildWorkspaceSnapshotForSession(session);
  return (
    <AppShell
      sessionUser={session}
      initialPortal="student"
      initialTab={(params.tab as StudentTab | undefined) ?? "home"}
      initialLessonId={params.lesson ?? null}
      initialPuzzleId={params.puzzle ?? null}
      initialWorkspace={initialWorkspace}
    />
  );
}
