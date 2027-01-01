"use client";

import React, { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Rotate3D, Sun, Sunset, Moon, ArrowUpRight, Volume2, VolumeX, Menu, X } from "lucide-react";
import { BotAvatar } from "@/components/BotAvatar";
import { Logo } from "@/components/ui/Logo";
import { PipoMascot } from "@/components/PipoMascot";
import type { FocusKey, LightingKey } from "@/lib/landing-3d-engine";
import type { BotAvatarKey } from "@/types/ssci";
import "./landing3d.css";

const LandingChessStage3D = dynamic(
  () =>
    import("@/components/LandingChessStage3D").then((m) => ({
      default: m.LandingChessStage3D,
    })),
  { ssr: false }
);

const LandingMiniPuzzle = dynamic(
  () =>
    import("@/components/LandingMiniPuzzle").then((m) => ({
      default: m.LandingMiniPuzzle,
    })),
  {
    ssr: false,
    loading: () => (
      <div className="min-h-[380px] rounded-[20px] bg-white/60 p-6 text-sm text-[var(--wf-cocoa)]">
        Memuat papan taktik interaktif…
      </div>
    ),
  }
);

export interface LandingBotPreview {
  id: string;
  name: string;
  elo: number;
  avatarKey: BotAvatarKey;
  accentColor: string;
}

interface LandingPage3DClientProps {
  lessonCount: number;
  puzzleCount: number;
  botCount: number;
  featuredBots: LandingBotPreview[];
}

interface CurriculumCard {
  key: FocusKey;
  step: string;
  title: string;
  cue: string;
  description: string;
  glyph: "pawn" | "bishop" | "knight" | "king";
}

const LIGHTING_ORDER: { key: LightingKey; label: string }[] = [
  { key: "sunset", label: "Sore" },
  { key: "morning", label: "Pagi" },
  { key: "night", label: "Malam" },
];

function PieceGlyph({ kind }: { kind: CurriculumCard["glyph"] }) {
  if (kind === "pawn") {
    return (
      <svg viewBox="0 0 32 32" fill="currentColor" className="h-8 w-8">
        <circle cx="16" cy="9.5" r="4.2" />
        <path d="M12 15.2h8c-.8 2.4-1.3 4.8-1.4 7.3h2.9v2.2h-11v-2.2h2.9c-.1-2.5-.6-4.9-1.4-7.3z" />
        <rect x="8.5" y="25.8" width="15" height="2.7" rx="1.2" />
      </svg>
    );
  }
  if (kind === "bishop") {
    return (
      <svg viewBox="0 0 32 32" fill="currentColor" className="h-8 w-8">
        <circle cx="16" cy="6.4" r="2.1" />
        <path d="M16 9.2c-3.5 1.8-5.4 5-5.4 8.2 0 1.9.8 3.5 2 4.6h6.8c1.2-1.1 2-2.7 2-4.6 0-3.2-1.9-6.4-5.4-8.2zm2.2 4.7l-3.7 3.7-1.2-1.2 3.7-3.7 1.2 1.2z" />
        <rect x="10.2" y="22.8" width="11.6" height="2.1" rx="0.9" />
        <rect x="8.5" y="25.8" width="15" height="2.7" rx="1.2" />
      </svg>
    );
  }
  if (kind === "knight") {
    return (
      <svg viewBox="0 0 32 32" fill="currentColor" className="h-8 w-8">
        <path d="M11 26.2h12.2v2.4H8.8v-2.4H11zm1-1.6c.4-3.7 2.2-6.1 4.2-7.8-1.8.4-3.5 1-5 1.9l-2.3-2.1 2.4-5.4c.7-1.6 1.9-2.8 3.6-3.4l.7-2.2 2.4 1.6c3.8.6 6.2 3.8 6.2 8.7 0 3.7-1.4 6.5-2.6 8.7H12z" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 32 32" fill="currentColor" className="h-8 w-8">
      <path d="M15 4h2v2.4h2.4v2H17v2.1c2.8.4 5.2 2.2 5.2 5.2 0 2.5-1.4 4.5-2.6 6.8h2v2.2H10.4v-2.2h2c-1.2-2.3-2.6-4.3-2.6-6.8 0-3 2.4-4.8 5.2-5.2V8.4h-2.4v-2H15V4z" />
      <rect x="8.5" y="25.8" width="15" height="2.7" rx="1.2" />
    </svg>
  );
}

export function LandingPage3DClient({
  lessonCount,
  puzzleCount,
  botCount,
  featuredBots,
}: LandingPage3DClientProps) {
  const [activeFocus, setActiveFocus] = useState<FocusKey>("pra-pemula");
  const [lightIdx, setLightIdx] = useState(0);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [spinNonce, setSpinNonce] = useState(0);
  const [highlightPulse, setHighlightPulse] = useState(false);
  const [preview, setPreview] = useState(0);
  const [available, setAvailable] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
        menuButtonRef.current?.focus();
      }
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [menuOpen]);

  const trackRef = useRef<HTMLDivElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);

  const lighting = LIGHTING_ORDER[lightIdx];

  const cards: CurriculumCard[] = [
    {
      key: "pra-pemula",
      step: "Tahap 00",
      title: "Pra-Pemula",
      cue: "Pion maju satu petak",
      glyph: "pawn",
      description: "Kenali setiap bidak dan coba langkah pertamamu di papan.",
    },
    {
      key: "basic",
      step: "Tahap 01",
      title: "Basic",
      cue: "Gajah bergerak diagonal",
      glyph: "bishop",
      description: "Pelajari pembukaan, rokade, dan cara membuat skakmat.",
    },
    {
      key: "intermediate",
      step: "Tahap 02",
      title: "Intermediate",
      cue: "Kuda melompat membentuk L",
      glyph: "knight",
      description: "Asah taktik dan strategi untuk memenangkan akhir permainan.",
    },
    {
      key: "portal",
      step: "Ekosistem",
      title: "Sparring & Portal",
      cue: "Lihat posisi raja",
      glyph: "king",
      description: "Uji kemampuan melawan bot dan ikuti kemajuan belajarmu.",
    },
  ];

  function playWoodTap(gainScale = 1, enabled = soundEnabled) {
    if (!enabled) return;
    try {
      if (!audioCtxRef.current) {
        const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (Ctx) audioCtxRef.current = new Ctx();
      }
      const ctx = audioCtxRef.current;
      if (!ctx) return;
      if (ctx.state === "suspended") void ctx.resume();
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(215, now);
      osc.frequency.exponentialRampToValueAtTime(72, now + 0.055);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.16 * gainScale, now + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.08);
    } catch {
      // Ignore audio errors on restricted devices
    }
  }

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 28);
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    return () => {
      void audioCtxRef.current?.close();
      audioCtxRef.current = null;
      window.removeEventListener("scroll", onScroll);
    };
  }, []);

  function selectFocus(index: number, keyboard = false) {
    const next = (index + cards.length) % cards.length;
    setActiveFocus(cards[next].key);
    setPreview(n => n + 1);
    playWoodTap();
    const track = trackRef.current;
    const button = track?.children[next] as HTMLButtonElement | undefined;
    if (!track || !button) return;
    if (keyboard) button.focus({ preventScroll: true });
    track.scrollTo({
      left: button.offsetLeft - (track.clientWidth - button.offsetWidth) / 2,
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
  }

  const current = cards.findIndex(card => card.key === activeFocus);
  const LightIcon = [Sunset, Sun, Moon][lightIdx];

  return (
    <div className="ssci-landing-3d" data-lighting={lighting.key}>
      {/* Warm Atmospheric Backdrop */}
      <div className="wf-ambient" aria-hidden="true">
        <div className="wf-vignette" />
      </div>

      {/* Real-time WebGL 3D Chess Board & Sculpted Pieces */}
      <LandingChessStage3D
        focus={activeFocus}
        lighting={lighting.key}
        spinNonce={spinNonce}
        preview={preview}
        onAvailable={setAvailable}
        highlightPulse={highlightPulse}
      />

      {/* Top Navigation */}
      <header className={`wf-nav ${scrolled ? "is-scrolled" : ""}`}>
        <div className="wf-nav-inner relative flex items-center justify-between gap-2 lg:gap-4">
          <Link href="/" className="inline-flex shrink-0 items-center gap-2 lg:gap-3">
            <Logo size={40} className="rounded-full bg-white/80 p-0.5 shadow-sm" />
            <span className="flex flex-col leading-tight">
              <span className="font-display text-[1.06rem] font-extrabold tracking-tight text-[var(--wf-ink)]">
                SSCI Learn
              </span>
              <span className="hidden text-xs font-medium text-[var(--wf-cocoa)] lg:inline">
                Sekolah Satya Catur Indonesia
              </span>
            </span>
          </Link>

          <nav className="hidden items-center gap-3 lg:flex lg:gap-8" aria-label="Navigasi utama">
            <a
              href="#kurikulum"
              className="text-sm font-semibold text-[var(--wf-ink)]/80 transition-colors hover:text-[var(--wf-accent)]"
            >
              Kurikulum
            </a>
            <a
              href="#puzzle"
              className="text-sm font-semibold text-[var(--wf-ink)]/80 transition-colors hover:text-[var(--wf-accent)]"
            >
              Coba Puzzle
            </a>
            <a
              href="#portal"
              className="text-sm font-semibold text-[var(--wf-ink)]/80 transition-colors hover:text-[var(--wf-accent)]"
            >
              Fitur &amp; Sparring
            </a>
          </nav>

          <button
            ref={menuButtonRef}
            type="button"
            aria-label={menuOpen ? "Tutup navigasi" : "Buka navigasi"}
            aria-controls="landing-mobile-nav"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((open) => !open)}
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border border-white/90 bg-white/90 text-[var(--wf-ink)] lg:hidden"
          >
            {menuOpen ? <X size={22} aria-hidden="true" /> : <Menu size={22} aria-hidden="true" />}
          </button>
          {menuOpen && (
            <nav
              id="landing-mobile-nav"
              aria-label="Navigasi utama ponsel"
              className="absolute inset-x-0 top-full z-40 mt-3 flex flex-col rounded-2xl border border-[var(--wf-glass-border)] bg-[#fffaf3] p-3 shadow-lg lg:hidden"
            >
              <a href="#kurikulum" onClick={() => setMenuOpen(false)} className="flex min-h-11 items-center rounded-lg px-4 font-semibold text-[var(--wf-ink)] hover:bg-white">Kurikulum</a>
              <a href="#puzzle" onClick={() => setMenuOpen(false)} className="flex min-h-11 items-center rounded-lg px-4 font-semibold text-[var(--wf-ink)] hover:bg-white">Coba Puzzle</a>
              <a href="#portal" onClick={() => setMenuOpen(false)} className="flex min-h-11 items-center rounded-lg px-4 font-semibold text-[var(--wf-ink)] hover:bg-white">Fitur &amp; Sparring</a>
            </nav>
          )}

          <Link
            href="/login"
            className="inline-flex min-h-11 items-center justify-center rounded-full border border-white/90 bg-white/90 px-3 text-sm font-bold sm:px-6 text-[var(--illust-281812)] shadow-[0_8px_24px_rgba(48,25,16,0.09)] transition-[transform,background-color,box-shadow] hover:-translate-y-0.5 hover:bg-white hover:shadow-[0_12px_28px_rgba(48,25,16,0.14)]"
          >
            Masuk <ArrowUpRight size={16} className="ml-2" />
          </Link>
        </div>
      </header>

      <main className="relative z-10">
        <section id="kurikulum" className="wf-hero">
          <div className="wf-composition">
            <div className="wf-intro">
              <h1 className="wf-editorial">
                <span className="wf-title-mask"><span>BELAJAR</span></span>{" "}
                <span className="wf-title-mask"><span>CATUR</span></span>
              </h1>
              <p className="wf-hero-copy">
                Pelajari catur lewat <strong>{lessonCount} materi</strong>,{" "}
                <strong>{puzzleCount} puzzle</strong>, dan latihan tanding melawan <strong>{botCount} bot</strong>.
              </p>
              <div className="wf-hero-cta">
                <Link className="wf-primary" href="/login">Mulai Belajar <ArrowUpRight size={18} /></Link>
                <a href="#puzzle" className="wf-glass">Coba 1 Puzzle</a>
              </div>
            </div>
            <div className="wf-board-slot">
              <div className="wf-controls wf-glass" role="group" aria-label="Kontrol papan">
                {available && <button type="button" onClick={() => {
                  setSpinNonce(n => n+1);
                  playWoodTap(.7);
                }}><Rotate3D size={17} />Putar 3D</button>}
                <button type="button" onClick={() => {
                  setLightIdx(i => (i + 1) % LIGHTING_ORDER.length);
                  playWoodTap(.65);
                }} aria-label={`Pencahayaan ${lighting.label}, ganti suasana`}>
                  <LightIcon size={17} />{lighting.label}
                </button>
                <button type="button" onClick={() => {
                  playWoodTap(1, !soundEnabled);
                  setSoundEnabled(!soundEnabled);
                }} aria-pressed={soundEnabled} aria-label="Suara bidak catur">
                  {soundEnabled ? <Volume2 size={17} /> : <VolumeX size={17} />}
                </button>
              </div>
              {!available && <div className="wf-poster" aria-hidden="true" />}
            </div>
          </div>
          <div className="wf-dock" role="group" aria-label="Tahapan kurikulum SSCI">
            <div className="wf-arrows">
              <button type="button" className="wf-glass" onClick={() => selectFocus(current-1)} aria-label="Tahap sebelumnya">
                <ChevronLeft size={19} />
              </button>
              <button type="button" className="wf-glass" onClick={() => selectFocus(current+1)} aria-label="Tahap berikutnya">
                <ChevronRight size={19} />
              </button>
            </div>
            <div ref={trackRef} className="wf-track" onKeyDown={event => {
              const keys: Record<string, number> = { ArrowRight: current+1, ArrowLeft: current-1, Home: 0, End: cards.length-1 };
              if (Object.hasOwn(keys, event.key)) {
                event.preventDefault();
                selectFocus(keys[event.key], true);
              }
            }}>
              {cards.map((card,index) => (
                <button key={card.key} type="button" onClick={() => selectFocus(index)}
                  className="wf-glass wf-carousel-card" aria-pressed={activeFocus === card.key}>
                  <span className="wf-piece"><PieceGlyph kind={card.glyph} /></span>
                  <span className="wf-step">{card.step}</span>
                  <strong>{card.title}</strong>
                  <span className="wf-summary">{card.description}</span>
                </button>
              ))}
            </div>
            <span className="sr-only" aria-live="polite">{cards[current].title}. {cards[current].cue}.</span>
          </div>
        </section>

        {/* SECTION 2: LIVE PLAYABLE MINI-PUZZLE + COACH PIPO (Scroll-driven 3D glides left) */}
        <section
          id="puzzle"
          className="mx-auto flex min-h-[90vh] max-w-[1320px] items-center px-5 py-20 sm:px-10 lg:px-14"
        >
          <div className="ml-auto w-full max-w-[610px] space-y-6">
            <div className="flex items-start gap-4">
              <div className="wf-glass shrink-0 rounded-2xl p-2">
                <PipoMascot mood="happy" size={56} />
              </div>
              <div>
                <h2 className="wf-editorial text-[clamp(2.2rem,4.6vw,3.55rem)] font-bold leading-[1.02] tracking-tight text-[var(--wf-ink)]">
                  Bisakah kamu skakmat?
                </h2>
                <p className="mt-2.5 text-[0.98rem] leading-relaxed text-[var(--wf-cocoa)]">
                  Coach Pipo punya satu puzzle untukmu. Cari cara agar raja hitam tak bisa kabur.
                </p>
              </div>
            </div>

            <div
              className="wf-glass-strong rounded-[26px] p-2 sm:p-3"
              onMouseEnter={() => setHighlightPulse(true)}
              onMouseLeave={() => setHighlightPulse(false)}
            >
              <LandingMiniPuzzle />
            </div>
          </div>
        </section>

        {/* SECTION 3: 3 PERAN PORTAL & LAWAN SPARRING PILIHAN (3D glides right) */}
        <section
          id="portal"
          className="mx-auto flex min-h-[88vh] max-w-[1320px] items-center px-5 py-20 sm:px-10 lg:px-14"
        >
          <div className="mr-auto w-full max-w-[680px] space-y-6">
            <div>
              <h2 className="wf-editorial text-[clamp(2.2rem,4.6vw,3.6rem)] font-bold leading-[1.02] tracking-tight text-[var(--wf-ink)]">
                Satu portal untuk kelas SSCI
              </h2>
              <p className="mt-3 max-w-[540px] text-[0.98rem] leading-relaxed text-[var(--wf-cocoa)]">
                Siswa berlatih, pelatih memantau perkembangan, dan admin mengelola kelas.
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <article
                className="wf-glass rounded-[22px] p-5 transition-transform hover:-translate-y-1 hover:border-[var(--wf-rose)]"
                onMouseEnter={() => setHighlightPulse(true)}
                onMouseLeave={() => setHighlightPulse(false)}
              >
                <p className="text-xs font-extrabold text-[var(--wf-accent)]">Siswa (6–15 tahun)</p>
                <p className="mt-2 text-[13px] leading-relaxed text-[var(--wf-cocoa)]">
                  Kerjakan PR, coba puzzle tiga menit, dan pelajari lagi langkah yang terlewat saat sparring.
                </p>
              </article>

              <article
                className="wf-glass rounded-[22px] p-5 transition-transform hover:-translate-y-1 hover:border-[var(--wf-rose)]"
                onMouseEnter={() => setHighlightPulse(true)}
                onMouseLeave={() => setHighlightPulse(false)}
              >
                <p className="text-xs font-extrabold text-[var(--wf-accent)]">Pelatih Kelas</p>
                <p className="mt-2 text-[13px] leading-relaxed text-[var(--wf-cocoa)]">
                  Pilih latihan sesuai kemampuan siswa dan bagikan laporan kemajuan kepada orang tua.
                </p>
              </article>

              <article
                className="wf-glass rounded-[22px] p-5 transition-transform hover:-translate-y-1 hover:border-[var(--wf-rose)]"
                onMouseEnter={() => setHighlightPulse(true)}
                onMouseLeave={() => setHighlightPulse(false)}
              >
                <p className="text-xs font-extrabold text-[var(--wf-accent)]">Admin Sekolah</p>
                <p className="mt-2 text-[13px] leading-relaxed text-[var(--wf-cocoa)]">
                  Atur akun siswa dan pelatih, kelola kelas, serta perbarui kumpulan soal.
                </p>
              </article>
            </div>

            {/* Featured Sparring Bots */}
            <div className="wf-glass rounded-[22px] p-5">
              <p className="text-sm font-bold text-[var(--wf-ink)]">Lawan sparring pilihan · Elo</p>
              <ul className="mt-3.5 flex flex-wrap gap-2.5">
                {featuredBots.map((bot) => (
                  <li
                    key={bot.id}
                    className="inline-flex items-center gap-2 rounded-full border border-white/70 bg-white/75 px-3 py-1.5 text-xs font-semibold text-[var(--illust-281812)] shadow-sm"
                  >
                    <BotAvatar avatarKey={bot.avatarKey} accentColor={bot.accentColor} size={24} />
                    <span>{bot.name.replace(" (Levy Rozman)", "")}</span>
                    <span className="font-extrabold text-ssci-rose-ink tabular-nums">{bot.elo}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        {/* SECTION 4: CLOSING PORTAL CTA & FOOTER */}
        <section id="closing" className="mx-auto flex min-h-[90vh] max-w-[1320px] flex-col justify-between gap-12 px-5 pb-10 pt-16 sm:px-10 lg:px-14">
          <div className="wf-glass-strong mx-auto my-auto w-full max-w-[740px] rounded-[30px] px-6 py-10 text-center sm:px-14 sm:py-14">
            <h2 className="wf-editorial text-[clamp(2.1rem,4.4vw,3.4rem)] font-bold leading-[1.06] text-[var(--wf-ink)]">
              Siap melanjutkan latihan hari ini?
            </h2>
            <p className="mx-auto mt-3.5 max-w-[500px] text-sm leading-relaxed text-[var(--wf-cocoa)] sm:text-base">
              Buka kembali materi, kerjakan PR, atau tantang lawan sparring pilihanmu.
            </p>
            <div className="mt-7 flex justify-center">
              <Link
                href="/login"
                className="inline-flex min-h-12 items-center justify-center rounded-full bg-[var(--wf-rose)] px-9 text-base font-bold text-white shadow-[0_16px_34px_rgba(192,73,84,0.36)] transition-[transform,background-color,box-shadow] hover:-translate-y-0.5 hover:bg-[var(--wf-rose-deep)]"
              >
                Masuk ke Portal Siswa
              </Link>
            </div>
          </div>

          <footer className="flex flex-wrap items-center justify-between gap-4 border-t border-[var(--wf-glass-border)] pt-6 text-[13px] text-[var(--wf-cocoa)]">
            <p>© {new Date().getFullYear()} Sekolah Satya Catur Indonesia</p>
            <Link
              href="/login"
              className="font-bold text-[var(--wf-accent)] underline-offset-4 transition-colors hover:underline"
            >
              Masuk ke Portal →
            </Link>
          </footer>
        </section>
      </main>
    </div>
  );
}
