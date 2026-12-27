import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import localFont from "next/font/local";
import "./globals.css";

// Self-hosted Figtree (SIL OFL, see ./fonts/OFL-LICENSE.txt). Loaded through next/font so it is
// preloaded and paired with a size-adjusted fallback, which keeps text from shifting when the
// web font arrives. Only the latin file is declared: next/font/local cannot split one family
// into unicode-range subsets, and latin covers every character the app writes.
const figtree = localFont({
  src: [
    { path: "./fonts/figtree-latin-wght-normal.woff2", weight: "300 900", style: "normal" },
  ],
  display: "swap",
  variable: "--font-figtree",
  fallback: ["ui-sans-serif", "system-ui", "sans-serif"],
  adjustFontFallback: "Arial",
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
  title: {
    default: "SSCI Learn — Sekolah Satya Catur Indonesia",
    template: "%s — SSCI Learn",
  },
  description:
    "Platform pembelajaran catur digital interaktif untuk materi, taktik, sparring AI Stockfish 6 level, analisis partai PGN, latihan ulang SRS, visi papan, dan monitoring kelas SSCI.",
  manifest: "/manifest.json",
  openGraph: {
    title: "SSCI Learn — Sekolah Satya Catur Indonesia",
    description:
      "Platform pembelajaran catur digital interaktif untuk materi, taktik, sparring AI Stockfish, analisis partai, dan monitoring kelas SSCI.",
    locale: "id_ID",
    type: "website",
    siteName: "SSCI Learn",
  },
};

export const viewport: Viewport = {
  themeColor: "#c04954",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Reading the request opts every HTML route, including the static 404 shell,
  // into per-request rendering so Next can stamp the middleware CSP nonce.
  await headers();
  return (
    <html lang="id" className={figtree.variable}>
      <body className="min-h-screen bg-ssci-bg font-sans text-ssci-ink antialiased">
        {children}
      </body>
    </html>
  );
}
