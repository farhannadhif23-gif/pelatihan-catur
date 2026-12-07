"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowLeft, Eye, EyeOff, KeyRound } from "lucide-react";

const DEMO_ACCOUNTS = [
  {
    label: "Rafi Pratama — Siswa Pemula",
    username: "rafi.ssci",
    password: "catur123",
    role: "Siswa",
  },
  {
    label: "Keisha Putri — Siswa Junior",
    username: "keisha.ssci",
    password: "catur123",
    role: "Siswa",
  },
  {
    label: "Coach Dimas — Pelatih",
    username: "coach.dimas",
    password: "ssci2026",
    role: "Pelatih",
  },
  {
    label: "Admin Sekolah SSCI",
    username: "admin.ssci",
    password: "admin2026",
    role: "Admin",
  },
];

export function LoginForm() {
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
        error?: string;
      };

      if (!res.ok || !data.authenticated) {
        setError(
          data.error ?? "Gagal masuk. Periksa kembali username dan password."
        );
        setLoading(false);
        return;
      }

      router.replace("/");
      router.refresh();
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
              className="h-9 w-9 object-contain"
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
            href="/"
            className="inline-flex items-center gap-1.5 rounded-md border border-[#cfc8be] bg-white px-3.5 py-2 text-xs font-semibold text-[#161b26] transition-colors hover:bg-[#f1ede8]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Halaman Awal
          </Link>
        </div>
      </header>

      <main className="mx-auto flex min-h-[calc(100vh-116px)] max-w-md items-center px-4 py-10">
        <div className="w-full rounded-xl border border-[#e4dfd8] bg-white p-7">
          <h1 className="font-display text-2xl font-extrabold text-[#161b26]">
            Masuk ke SSCI Learn
          </h1>
          <p className="mt-1 text-sm text-[#525b6c]">
            Gunakan akun siswa, pelatih, atau admin sekolah Anda.
          </p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="username"
                className="mb-1.5 block text-sm font-semibold text-[#161b26]"
              >
                Username / NIS
              </label>
              <input
                id="username"
                name="username"
                type="text"
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="rafi.ssci atau coach.dimas"
                required
                className="w-full rounded-md border border-[#cfc8be] bg-white px-3 py-2.5 text-base text-[#161b26] placeholder:text-[#667085] focus:border-[#c04954]"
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
                  className="w-full rounded-md border border-[#cfc8be] bg-white py-2.5 pl-3 pr-11 text-base text-[#161b26] focus:border-[#c04954]"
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

            <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[#525b6c]">
              <input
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
              className="flex min-h-[44px] w-full items-center justify-center rounded-md bg-[#c04954] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#a73a44] disabled:opacity-60"
            >
              {loading ? "Memverifikasi..." : "Masuk"}
            </button>
          </form>

          <div className="mt-6 border-t border-[#e4dfd8] pt-4">
            <button
              type="button"
              onClick={() => setShowDemoHelp((v) => !v)}
              aria-expanded={showDemoHelp}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#a4343f] hover:underline"
            >
              <KeyRound className="h-3.5 w-3.5" />
              {showDemoHelp
                ? "Sembunyikan akun demo"
                : "Lihat akun demo untuk pengujian"}
            </button>

            {showDemoHelp && (
              <div className="mt-3 divide-y divide-[#e4dfd8] rounded-md border border-[#e4dfd8]">
                {DEMO_ACCOUNTS.map((acc) => (
                  <button
                    key={acc.username}
                    type="button"
                    onClick={() => {
                      setUsername(acc.username);
                      setPassword(acc.password);
                      setError(null);
                    }}
                    className="flex w-full items-center justify-between px-3 py-2.5 text-left transition-colors hover:bg-[#f7f5f2]"
                  >
                    <div>
                      <p className="text-xs font-semibold text-[#161b26]">
                        {acc.label}
                      </p>
                      <p className="font-mono text-xs text-[#525b6c]">
                        {acc.username} / {acc.password}
                      </p>
                    </div>
                    <span className="notation-chip">{acc.role}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
