import type { ReactNode } from "react";

type StatusTone = "neutral" | "success" | "danger" | "warn" | "rose";

const TONE_CLASS: Record<StatusTone, string> = {
  neutral: "border-ssci-border bg-ssci-bg text-ssci-muted",
  success: "border-ssci-success-border bg-ssci-success-soft text-ssci-success",
  danger: "border-ssci-danger-border bg-ssci-danger-soft text-ssci-danger",
  warn: "border-ssci-warn-border bg-ssci-warn-soft text-ssci-warn",
  rose: "border-ssci-rose-border bg-ssci-rose-soft text-ssci-rose-ink",
};

export function StatusPill({
  tone = "neutral",
  children,
  className = "",
}: {
  tone?: StatusTone;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${TONE_CLASS[tone]} ${className}`.trim()}
    >
      {children}
    </span>
  );
}
