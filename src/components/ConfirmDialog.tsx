"use client";

import React, { useId } from "react";
import { AlertTriangle, X } from "lucide-react";
import { ModalSurface } from "@/components/ModalSurface";

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = "Ya, Lanjutkan",
  cancelLabel = "Batal",
  danger = true,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const titleId = useId();
  const descriptionId = useId();

  if (!open) return null;

  return (
    <ModalSurface labelledBy={titleId} describedBy={descriptionId} onDismiss={onCancel} dismissOnBackdrop className="max-w-md">
      <div className="p-5 sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div
              className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                danger
                  ? "bg-[#fef3f2] text-[#b42318]"
                  : "bg-[#fdf2f3] text-[#a4343f]"
              }`}
            >
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div>
              <h2
                id={titleId}
                className="font-display text-base font-bold text-[#161b26]"
              >
                {title}
              </h2>
              <p
                id={descriptionId}
                className="mt-1.5 text-sm leading-relaxed text-[#525b6c]"
              >
                {description}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Tutup dialog"
            className="rounded-md p-1 text-[#525b6c] hover:bg-[#f1ede8] hover:text-[#161b26]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-6 flex flex-wrap justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            data-initial-focus
            className="min-h-[40px] rounded-md border border-[#cfc8be] bg-white px-4 py-2 text-xs font-semibold text-[#161b26] transition-colors hover:bg-[#f1ede8]"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`min-h-[40px] rounded-md px-4 py-2 text-xs font-semibold text-white transition-colors ${
              danger
                ? "bg-[#b42318] hover:bg-[#912018]"
                : "bg-[#c04954] hover:bg-[#a73a44]"
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </ModalSurface>
  );
}
