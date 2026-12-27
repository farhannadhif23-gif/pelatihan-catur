import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { LoginForm } from "@/components/LoginForm";
import { getServerSession } from "@/lib/auth";
import { portalDestination } from "@/lib/portal-destination";

export const metadata: Metadata = { title: "Masuk" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const [session, params] = await Promise.all([getServerSession(), searchParams]);
  const next = typeof params.next === "string" ? params.next : undefined;
  if (session) {
    redirect(portalDestination(next, session.role));
  }
  return <LoginForm next={next} />;
}
