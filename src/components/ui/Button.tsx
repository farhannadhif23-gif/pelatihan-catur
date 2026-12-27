import type { ButtonHTMLAttributes, ReactNode } from "react";

type ButtonVariant = "primary" | "secondary" | "plain" | "danger";

export const BUTTON_VARIANT_CLASS: Record<ButtonVariant, string> = {
  primary:
    "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-md bg-ssci-rose px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-ssci-rose-hover disabled:opacity-60",
  secondary:
    "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-md border border-ssci-border-strong bg-white px-4 py-2 text-sm font-semibold text-ssci-ink transition-colors hover:bg-ssci-subtle-bg disabled:opacity-60",
  plain:
    "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-md px-3 py-2 text-sm font-semibold text-ssci-muted transition-colors hover:bg-ssci-subtle-bg hover:text-ssci-ink disabled:opacity-60",
  danger:
    "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-md bg-ssci-danger px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-ssci-danger disabled:opacity-60",
};

export function Button({
  variant = "primary",
  className = "",
  children,
  type = "button",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  children: ReactNode;
}) {
  return (
    <button type={type} className={`${BUTTON_VARIANT_CLASS[variant]} ${className}`.trim()} {...props}>
      {children}
    </button>
  );
}
