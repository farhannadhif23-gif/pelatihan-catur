"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowLeft, Eye, EyeOff, KeyRound } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Logo } from "@/components/ui/Logo";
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
    <div className="min-h-screen bg-ssci-bg text-ssci-ink">
      <header className="border-b border-ssci-border bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-3.5">
          <Link href="/" className="flex items-center gap-3">
            <Logo size={44} />
            <div>
              <p className="font-display text-lg font-extrabold leading-tight text-ssci-ink">
                SSCI Learn
              </p>
              <p className="text-[13px] text-ssci-muted">
                Sekolah Satya Catur Indonesia
              </p>
            </div>
          </Link>

          <Link
            href="/"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-ssci-border-strong bg-white px-3.5 text-sm font-semibold text-ssci-ink transition-colors duration-200 hover:bg-ssci-subtle-bg"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Halaman Awal
          </Link>
        </div>
      </header>

      <div aria-hidden="true" className="checker-band" />
      <main className="mx-auto flex min-h-[calc(100vh-140px)] max-w-md items-center px-4 py-10">
        <div className="w-full rounded-xl border border-ssci-border bg-white p-7 shadow-[0_18px_40px_-24px_rgba(22,27,38,0.35)]">
          <h1 className="font-display text-2xl font-extrabold text-ssci-ink">
            Masuk ke SSCI Learn
          </h1>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="username"
                className="mb-1.5 block text-sm font-semibold text-ssci-ink"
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
                className="min-h-11 w-full rounded-md border border-ssci-border-strong bg-white px-3 py-2.5 text-base text-ssci-ink transition-colors duration-200 placeholder:text-ssci-subtle focus:border-ssci-rose"
              />
            </div>

            <div>
              <label
                htmlFor="password"
                className="mb-1.5 block text-sm font-semibold text-ssci-ink"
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
                  className="min-h-11 w-full rounded-md border border-ssci-border-strong bg-white py-2.5 pl-3 pr-11 text-base text-ssci-ink transition-colors duration-200 focus:border-ssci-rose"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-md text-ssci-muted hover:bg-ssci-subtle-bg hover:text-ssci-ink"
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
              className="flex cursor-pointer items-center gap-2 text-[13px] font-medium text-ssci-muted"
            >
              <input
                id="login-remember-me"
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="h-4 w-4 rounded accent-ssci-rose"
              />
              Simpan sesi login selama 30 hari
            </label>

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-md border border-ssci-danger-border bg-ssci-danger-soft px-3.5 py-2.5 text-sm font-medium text-ssci-danger"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <Button type="submit" disabled={loading} className="w-full">
              {loading ? "Memverifikasi..." : "Masuk"}
            </Button>
          </form>

          <div className="mt-6 border-t border-ssci-border pt-4">
            <p className="text-[13px] leading-relaxed text-ssci-muted">
              Lupa password atau belum memiliki akun? Hubungi Admin Sekolah SSCI
              untuk pembuatan akun atau reset sandi.
            </p>

            {SHOW_DEMO_PANEL && DEMO_USERNAMES.length > 0 && (
              <div className="mt-3">
                <button
                  type="button"
                  onClick={() => setShowDemoHelp((v) => !v)}
                  aria-expanded={showDemoHelp}
                  className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-ssci-rose-ink underline-offset-4 transition-colors duration-200 hover:underline"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  {showDemoHelp
                    ? "Sembunyikan daftar username demo"
                    : "Isi cepat username pengujian lokal"}
                </button>

                {showDemoHelp && (
                  <div className="mt-2.5 divide-y divide-ssci-border rounded-md border border-ssci-border">
                    {DEMO_USERNAMES.map((acc) => (
                      <button
                        key={acc.username}
                        type="button"
                        onClick={() => {
                          setUsername(acc.username);
                          setError(null);
                        }}
                        className="flex w-full items-center justify-between px-3 py-2.5 text-left transition-colors duration-200 hover:bg-ssci-bg"
                      >
                        <div>
                          <p className="text-[13px] font-semibold text-ssci-ink">
                            {acc.label}
                          </p>
                          <p className="text-[13px] text-ssci-muted">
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
