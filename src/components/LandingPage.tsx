import React from "react";
import Link from "next/link";
import { PipoMascot } from "@/components/PipoMascot";
import { SEED_LESSONS, SEED_PUZZLES } from "@/data/curriculum";

export function LandingPage() {
  const levels = [
    {
      num: "01",
      name: "Basic — Dasar & Pembukaan",
      detail:
        "Langkah buah, tiga aturan emas pembukaan, rokade aman, dan pola skakmat baris belakang.",
    },
    {
      num: "02",
      name: "Intermediate — Taktik Inti",
      detail:
        "Latihan puzzle adaptif per tema: Garpu (Fork), Paku (Pin), Tusuk Sate (Skewer), dan Serangan Terbuka.",
    },
    {
      num: "03",
      name: "Advance — Endgame & Evaluasi",
      detail:
        "Skakmat Raja + Menteri, tangga Benteng, promosi pion, serta bedah blunder bersama Coach Pipo.",
    },
  ];

  return (
    <div className="min-h-screen bg-[#f7f5f2] text-[#161b26]">
      <header className="border-b border-[#e4dfd8] bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-3.5">
          <Link href="/" className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/ssci-logo.png"
              alt="Logo Sekolah Satya Catur Indonesia"
              className="h-10 w-10 object-contain"
            />
            <div>
              <p className="font-display text-base font-extrabold leading-tight text-[#161b26]">
                SSCI Learn
              </p>
              <p className="text-xs text-[#667085]">
                Sekolah Satya Catur Indonesia
              </p>
            </div>
          </Link>

          <Link
            href="/login"
            className="inline-flex min-h-[40px] items-center rounded-md bg-[#c04954] px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#a73a44]"
          >
            Masuk
          </Link>
        </div>
      </header>

      <main>
        {/* Hero ringkas — seluruh judul, keterangan, dan aksi utama terlihat di 1280x800 */}
        <section className="mx-auto grid max-w-6xl items-center gap-12 px-6 py-12 lg:grid-cols-[1.1fr_0.9fr] lg:py-16">
          <div>
            <h1 className="font-display text-4xl font-extrabold leading-[1.08] text-[#161b26] sm:text-5xl">
              Latihan catur terarah untuk{" "}
              <span className="text-[#a4343f]">murid SSCI</span>
            </h1>

            <p className="mt-4 max-w-xl text-base leading-relaxed text-[#525b6c]">
              Praktek langsung di papan interaktif, bank puzzle taktik per tema,
              sparring melawan lima level bot bersama Coach Pipo, serta PR
              mingguan dari pelatih kelas.
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Link
                href="/login"
                className="inline-flex min-h-[44px] items-center rounded-md bg-[#c04954] px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#a73a44]"
              >
                Masuk ke Portal
              </Link>
              <a
                href="#kurikulum"
                className="inline-flex min-h-[44px] items-center rounded-md border border-[#cfc8be] bg-white px-5 py-2.5 text-sm font-semibold text-[#161b26] transition-colors hover:bg-[#f1ede8]"
              >
                Lihat Kurikulum
              </a>
            </div>
          </div>

          <div className="rounded-xl border border-[#e4dfd8] bg-white p-6">
            <div className="flex items-center justify-between gap-4 border-b border-[#e4dfd8] pb-4">
              <div>
                <h2 className="font-display text-lg font-bold text-[#161b26]">
                  Tiga tahap pembelajaran
                </h2>
                <p className="mt-0.5 text-xs text-[#667085] tabular-nums">
                  {SEED_LESSONS.length} materi interaktif ·{" "}
                  {SEED_PUZZLES.length} puzzle taktik
                </p>
              </div>
              <PipoMascot mood="happy" size={50} className="shrink-0" />
            </div>

            <ol className="divide-y divide-[#e4dfd8]">
              {levels.map((lvl) => (
                <li
                  key={lvl.num}
                  className="flex items-start justify-between gap-4 py-3.5 first:pt-4 last:pb-0"
                >
                  <div>
                    <p className="text-sm font-bold text-[#161b26]">
                      {lvl.name}
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-[#525b6c]">
                      {lvl.detail}
                    </p>
                  </div>
                  <span className="notation-chip shrink-0">{lvl.num}</span>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Pita Kurikulum & Peran — tanpa grid 4 kartu ikon */}
        <section
          id="kurikulum"
          className="border-y border-[#e4dfd8] bg-white py-12"
        >
          <div className="mx-auto max-w-6xl px-6">
            <h2 className="font-display text-xl font-bold text-[#161b26]">
              Satu portal untuk seluruh aktivitas kelas SSCI
            </h2>

            <div className="mt-6 grid gap-8 md:grid-cols-3">
              <div>
                <p className="font-mono text-xs font-semibold text-[#a4343f]">
                  Siswa (6–15 tahun)
                </p>
                <p className="mt-1.5 text-sm leading-relaxed text-[#525b6c]">
                  Langsung melihat PR mingguan saat masuk, mempraktekkan materi
                  di papan, mengasah taktik, dan sparring melawan bot ELO
                  400–1550 dengan evaluasi langkah.
                </p>
              </div>
              <div>
                <p className="font-mono text-xs font-semibold text-[#a4343f]">
                  Pelatih Kelas
                </p>
                <p className="mt-1.5 text-sm leading-relaxed text-[#525b6c]">
                  Memantau akurasi tema taktik setiap siswa dalam satu tabel,
                  menerbitkan paket PR, dan menyusun materi atau puzzle baru
                  lewat FEN/PGN.
                </p>
              </div>
              <div>
                <p className="font-mono text-xs font-semibold text-[#a4343f]">
                  Admin Sekolah
                </p>
                <p className="mt-1.5 text-sm leading-relaxed text-[#525b6c]">
                  Mengelola akun siswa &amp; pelatih, pembagian kelas, moderasi
                  bank kurikulum, serta kuota harian AI Coach Pipo.
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-6 text-xs text-[#667085]">
        <p>© 2026 Sekolah Satya Catur Indonesia</p>
        <Link
          href="/login"
          className="font-semibold text-[#a4343f] hover:underline"
        >
          Masuk ke Portal →
        </Link>
      </footer>
    </div>
  );
}
