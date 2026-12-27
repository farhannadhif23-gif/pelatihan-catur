"use client";

import { useEffect } from "react";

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
    <main className="flex min-h-[60vh] items-center justify-center bg-[#f7f5f2] px-4 py-12">
      <div className="w-full max-w-md rounded-2xl border border-[#e4dfd8] bg-white p-8 text-center">
        <h1 className="font-display text-xl font-extrabold text-[#161b26]">
          Halaman gagal dimuat
        </h1>
        <p className="mt-2 text-sm text-[#525b6c]">
          Terjadi kesalahan yang tidak terduga. Data yang sudah tersimpan tetap aman.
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
  );
}
