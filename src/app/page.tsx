import { redirect } from "next/navigation";
import { LandingPage } from "@/components/LandingPage";
import { getServerSession } from "@/lib/auth";

export default async function HomePage() {
  const session = await getServerSession();
  if (session) {
    redirect(session.role === "admin" ? "/admin" : "/learn");
  }
  return <LandingPage />;
}
