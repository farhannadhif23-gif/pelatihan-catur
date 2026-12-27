"use client";

import { useEffect } from "react";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[UI] GLOBAL_ERROR", error);
  }, [error]);

  return (
    <html lang="id">
      <body className="min-h-screen bg-[#f7f5f2] font-sans text-[#161b26] antialiased">
        <main className="flex min-h-screen items-center justify-center px-4 py-12">
          <div className="w-full max-w-md rounded-2xl border border-[#e4dfd8] bg-white p-8 text-center">
            <h1 className="font-display text-xl font-extrabold text-[#161b26]">
              SSCI Learn sedang terganggu
            </h1>
            <p className="mt-2 text-sm text-[#525b6c]">
              Terjadi kesalahan pada aplikasi. Muat ulang halaman untuk mencoba lagi.
            </p>
            <button
              type="button"
              onClick={reset}
              className="mt-5 inline-flex min-h-[40px] items-center justify-center rounded-md bg-[#c04954] px-5 py-2 text-sm font-semibold text-white hover:bg-[#a73a44]"
            >
              Coba lagi
            </button>
          </div>
        </main>
      </body>
    </html>
  );
}
