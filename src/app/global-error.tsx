"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui/Button";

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
      <body className="min-h-screen bg-ssci-bg font-sans text-ssci-ink antialiased">
        <main className="flex min-h-screen items-center justify-center px-4 py-12">
          <div className="w-full max-w-md rounded-2xl border border-ssci-border bg-white p-8 text-center">
            <h1 className="font-display text-xl font-extrabold text-ssci-ink">
              SSCI Learn sedang terganggu
            </h1>
            <p className="mt-2 text-sm text-ssci-muted">
              Terjadi kesalahan pada aplikasi. Muat ulang halaman untuk mencoba lagi.
            </p>
            <Button className="mt-5" onClick={reset}>
              Coba lagi
            </Button>
          </div>
        </main>
      </body>
    </html>
  );
}
