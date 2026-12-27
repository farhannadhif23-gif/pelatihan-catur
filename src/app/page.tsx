import { LandingPage } from "@/components/LandingPage";

// Static: the "already signed in" redirect for `/` lives in src/middleware.ts.
export default function HomePage() {
  return <LandingPage />;
}
