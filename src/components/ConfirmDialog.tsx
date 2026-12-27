"use client";

import React, { useId } from "react";
import { AlertTriangle, X } from "lucide-react";
import { ModalSurface } from "@/components/ModalSurface";
import { Button } from "@/components/ui/Button";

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
                  ? "bg-ssci-danger-soft text-ssci-danger"
                  : "bg-ssci-rose-soft text-ssci-rose-ink"
              }`}
            >
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div>
              <h2
                id={titleId}
                className="font-display text-base font-bold text-ssci-ink"
              >
                {title}
              </h2>
              <p
                id={descriptionId}
                className="mt-1.5 text-sm leading-relaxed text-ssci-muted"
              >
                {description}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Tutup dialog"
            className="rounded-md p-1 text-ssci-muted hover:bg-ssci-subtle-bg hover:text-ssci-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-6 flex flex-wrap justify-end gap-2">
          <Button variant="secondary" onClick={onCancel} data-initial-focus>
            {cancelLabel}
          </Button>
          <Button variant={danger ? "danger" : "primary"} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </ModalSurface>
  );
}
