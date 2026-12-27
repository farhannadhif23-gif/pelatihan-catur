import type { Metadata } from "next";
import { LandingPage } from "@/components/LandingPage";

export const metadata: Metadata = {
  title: "Beranda",
};

// Static: the "already signed in" redirect for `/` lives in src/middleware.ts.
export default function HomePage() {
  return <LandingPage />;
}
