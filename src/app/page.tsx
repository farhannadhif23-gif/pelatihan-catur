import type { Metadata } from "next";
import { LandingPage } from "@/components/LandingPage";

export const metadata: Metadata = {
  title: "Beranda",
};

// Per-request render: middleware issues a fresh CSP nonce, and Next can stamp it
// onto scripts only when this page is not a build-time prerender. The signed-in
// redirect for `/` still lives in src/middleware.ts.
export const dynamic = "force-dynamic";

export default function HomePage() {
  return <LandingPage />;
}
