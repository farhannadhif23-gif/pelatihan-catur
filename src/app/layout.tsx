import type { Metadata, Viewport } from "next";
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
  title: "SSCI Learn — Sekolah Satya Catur Indonesia",
  description:
    "Platform pembelajaran catur digital interaktif untuk materi, taktik, sparring AI Stockfish 6 level, analisis partai PGN, latihan ulang SRS, visi papan, dan monitoring kelas SSCI.",
  manifest: "/manifest.json",
};

export const viewport: Viewport = {
  themeColor: "#c04954",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id" className={figtree.variable}>
      <body className="min-h-screen bg-[#f7f5f2] font-sans text-[#161b26] antialiased">
        {children}
      </body>
    </html>
  );
}
