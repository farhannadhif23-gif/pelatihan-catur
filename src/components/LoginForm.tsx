"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowLeft, Eye, EyeOff, KeyRound } from "lucide-react";
import { portalDestination } from "@/lib/portal-destination";

const SHOW_DEMO_PANEL =
  process.env.NEXT_PUBLIC_ENABLE_DEMO_ACCOUNTS === "true";

const DEMO_USERNAMES = SHOW_DEMO_PANEL
  ? [
      { label: "Admin Sekolah SSCI", username: "admin@ssci.id", role: "Admin" },
    ]
  : [];

export function LoginForm({ next }: { next?: string }) {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [showDemoHelp, setShowDemoHelp] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: username.trim(),
          password,
          rememberMe,
        }),
      });

      const data = (await res.json()) as {
        authenticated?: boolean;
        user?: { role?: "student" | "admin" };
        error?: string;
      };

      if (!res.ok || !data.authenticated) {
        setError(
          data.error ?? "Gagal masuk. Periksa kembali username dan password."
        );
        setLoading(false);
        return;
      }

      const target = portalDestination(next, data.user?.role === "admin" ? "admin" : "student");
      router.replace(target);
    } catch {
      setError("Koneksi ke server terputus. Coba tekan Masuk sekali lagi.");
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#f7f5f2] text-[#161b26]">
      <header className="border-b border-[#e4dfd8] bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-3.5">
          <Link href="/" className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/ssci-logo.png"
              alt="Logo Sekolah Satya Catur Indonesia"
              className="h-11 w-11 object-contain"
            />
            <div>
              <p className="font-display text-lg font-extrabold leading-tight text-[#161b26]">
                SSCI Learn
              </p>
              <p className="text-[13px] text-[#525b6c]">
                Sekolah Satya Catur Indonesia
              </p>
            </div>
          </Link>

          <Link
            href="/"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-[#cfc8be] bg-white px-3.5 text-sm font-semibold text-[#161b26] transition-colors duration-200 hover:bg-[#f1ede8]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Halaman Awal
          </Link>
        </div>
      </header>

      <div aria-hidden="true" className="checker-band" />
      <main className="mx-auto flex min-h-[calc(100vh-140px)] max-w-md items-center px-4 py-10">
        <div className="w-full rounded-xl border border-[#e4dfd8] bg-white p-7 shadow-[0_18px_40px_-24px_rgba(22,27,38,0.35)]">
          <h1 className="font-display text-2xl font-extrabold text-[#161b26]">
            Masuk ke SSCI Learn
          </h1>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="username"
                className="mb-1.5 block text-sm font-semibold text-[#161b26]"
              >
                Akun / Email SSCI
              </label>
              <input
                id="username"
                name="username"
                type="text"
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="nama@contoh.com"
                required
                className="min-h-11 w-full rounded-md border border-[#cfc8be] bg-white px-3 py-2.5 text-base text-[#161b26] transition-colors duration-200 placeholder:text-[#667085] focus:border-[#c04954]"
              />
            </div>

            <div>
              <label
                htmlFor="password"
                className="mb-1.5 block text-sm font-semibold text-[#161b26]"
              >
                Password
              </label>
              <div className="relative">
                <input
                  id="password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  className="min-h-11 w-full rounded-md border border-[#cfc8be] bg-white py-2.5 pl-3 pr-11 text-base text-[#161b26] transition-colors duration-200 focus:border-[#c04954]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-md text-[#525b6c] hover:bg-[#f1ede8] hover:text-[#161b26]"
                  aria-label={
                    showPassword ? "Sembunyikan password" : "Tampilkan password"
                  }
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            <label
              htmlFor="login-remember-me"
              className="flex cursor-pointer items-center gap-2 text-[13px] font-medium text-[#525b6c]"
            >
              <input
                id="login-remember-me"
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="h-4 w-4 rounded accent-[#c04954]"
              />
              Simpan sesi login selama 30 hari
            </label>

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-md border border-[#fecdca] bg-[#fef3f2] px-3.5 py-2.5 text-sm font-medium text-[#b42318]"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="flex min-h-11 w-full items-center justify-center rounded-md bg-[#c04954] px-4 py-2.5 text-sm font-semibold text-white transition-colors duration-200 hover:bg-[#a73a44] disabled:opacity-60"
            >
              {loading ? "Memverifikasi..." : "Masuk"}
            </button>
          </form>

          <div className="mt-6 border-t border-[#e4dfd8] pt-4">
            <p className="text-[13px] leading-relaxed text-[#525b6c]">
              Lupa password atau belum memiliki akun? Hubungi Admin Sekolah SSCI
              untuk pembuatan akun atau reset sandi.
            </p>

            {SHOW_DEMO_PANEL && DEMO_USERNAMES.length > 0 && (
              <div className="mt-3">
                <button
                  type="button"
                  onClick={() => setShowDemoHelp((v) => !v)}
                  aria-expanded={showDemoHelp}
                  className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#a4343f] underline-offset-4 transition-colors duration-200 hover:underline"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  {showDemoHelp
                    ? "Sembunyikan daftar username demo"
                    : "Isi cepat username pengujian lokal"}
                </button>

                {showDemoHelp && (
                  <div className="mt-2.5 divide-y divide-[#e4dfd8] rounded-md border border-[#e4dfd8]">
                    {DEMO_USERNAMES.map((acc) => (
                      <button
                        key={acc.username}
                        type="button"
                        onClick={() => {
                          setUsername(acc.username);
                          setError(null);
                        }}
                        className="flex w-full items-center justify-between px-3 py-2.5 text-left transition-colors duration-200 hover:bg-[#f7f5f2]"
                      >
                        <div>
                          <p className="text-[13px] font-semibold text-[#161b26]">
                            {acc.label}
                          </p>
                          <p className="text-[13px] text-[#525b6c]">
                            @{acc.username}
                          </p>
                        </div>
                        <span className="notation-chip">{acc.role}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
