import type { Metadata, Viewport } from "next";
import { SsciProvider } from "@/lib/store";
import "./globals.css";

export const metadata: Metadata = {
  title: "SSCI Learn — Sekolah Satya Catur Indonesia",
  description:
    "Platform pembelajaran catur digital interaktif untuk materi, taktik, sparring bot, tugas, badge pencapaian, dan monitoring perkembangan siswa SSCI.",
  manifest: "/manifest.json",
};

export const viewport: Viewport = {
  themeColor: "#f7f5f2",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id">
      <head>
        <link rel="preconnect" href="https://fonts.bunny.net" />
        <link
          href="https://fonts.bunny.net/css?family=figtree:400,500,600,700,800,900&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-screen bg-[#f7f5f2] text-[#161b26] antialiased">
        <SsciProvider>{children}</SsciProvider>
      </body>
    </html>
  );
}
