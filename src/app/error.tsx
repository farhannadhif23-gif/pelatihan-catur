"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui/Button";

export default function RouteError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[UI] ROUTE_ERROR", error);
  }, [error]);

  return (
    <main className="flex min-h-[60vh] items-center justify-center bg-ssci-bg px-4 py-12">
      <div className="w-full max-w-md rounded-2xl border border-ssci-border bg-white p-8 text-center">
        <h1 className="font-display text-xl font-extrabold text-ssci-ink">
          Halaman gagal dimuat
        </h1>
        <p className="mt-2 text-sm text-ssci-muted">
          Terjadi kesalahan yang tidak terduga. Data yang sudah tersimpan tetap aman.
        </p>
        <Button className="mt-5" onClick={reset}>
          Coba lagi
        </Button>
      </div>
    </main>
  );
}
