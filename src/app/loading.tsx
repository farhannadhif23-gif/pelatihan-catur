export default function Loading() {
  return (
    <div
      className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 py-8"
      role="status"
      aria-busy="true"
      aria-live="polite"
    >
      <span className="sr-only">Memuat halaman…</span>
      <div className="h-9 w-1/3 animate-pulse rounded-md bg-ssci-border" />
      <div className="h-4 w-1/2 animate-pulse rounded-md bg-ssci-subtle-bg" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="h-32 animate-pulse rounded-xl border border-ssci-border bg-white" />
        ))}
      </div>
      <div className="h-64 animate-pulse rounded-xl border border-ssci-border bg-white" />
    </div>
  );
}
