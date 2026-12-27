import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { AppShell } from "@/components/AppShell";
import { getServerSession } from "@/lib/auth";
import { buildWorkspaceSnapshotForSession } from "@/lib/workspace-snapshot";

export const metadata: Metadata = { title: "Panel Admin" };

export default async function AdminPage() {
  const session = await getServerSession();
  if (!session) redirect("/login?next=%2Fadmin");
  if (session.role !== "admin") {
    redirect("/learn");
  }
  const initialWorkspace = await buildWorkspaceSnapshotForSession(session);
  return (
    <AppShell
      sessionUser={session}
      initialPortal="admin"
      initialWorkspace={initialWorkspace}
    />
  );
}
