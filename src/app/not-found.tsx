import Link from "next/link";
import { BUTTON_VARIANT_CLASS } from "@/components/ui/Button";

export default function NotFound() {
  return (
    <main className="flex min-h-[60vh] items-center justify-center bg-ssci-bg px-4 py-12">
      <div className="w-full max-w-md rounded-2xl border border-ssci-border bg-white p-8 text-center">
        <h1 className="font-display text-xl font-extrabold text-ssci-ink">
          Halaman tidak ditemukan
        </h1>
        <p className="mt-2 text-sm text-ssci-muted">
          Alamat yang Anda buka tidak tersedia atau sudah dipindahkan.
        </p>
        <Link href="/" className={`mt-5 ${BUTTON_VARIANT_CLASS.primary}`}>
          Kembali ke Beranda SSCI
        </Link>
      </div>
    </main>
  );
}
