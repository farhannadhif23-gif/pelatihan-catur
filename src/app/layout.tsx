import type { Metadata, Viewport } from "next";
import { Figtree } from "next/font/google";
import "./globals.css";

const figtree = Figtree({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800", "900"],
  variable: "--font-figtree",
  display: "swap",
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
