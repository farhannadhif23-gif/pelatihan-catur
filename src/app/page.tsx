import { AppShell } from "@/components/AppShell";
import { LandingPage } from "@/components/LandingPage";
import { getServerSession } from "@/lib/auth";

export default async function HomePage() {
  const session = await getServerSession();
  if (!session) {
    return <LandingPage />;
  }
  return <AppShell sessionUser={session} />;
}
