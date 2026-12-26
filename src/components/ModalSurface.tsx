"use client";

import { useEffect, useRef, type ReactNode } from "react";

export function ModalSurface({ children, className, labelledBy, describedBy, label, onDismiss, dismissOnBackdrop = false }: {
  children: ReactNode;
  className: string;
  labelledBy?: string;
  describedBy?: string;
  label?: string;
  onDismiss: () => void;
  dismissOnBackdrop?: boolean;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialog.showModal();
    dialog.querySelector<HTMLElement>("[data-initial-focus]")?.focus();
    return () => {
      dialog.close();
      if (previous?.isConnected) previous.focus();
    };
  }, []);

  return (
    <dialog
      ref={dialogRef}
      aria-label={label}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      className={`m-auto max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] overflow-y-auto overscroll-contain rounded-xl border border-[#e4dfd8] bg-white p-0 text-[#161b26] shadow-xl backdrop:bg-[#161b26]/55 ${className}`}
      onCancel={(event) => {
        event.preventDefault();
        onDismiss();
      }}
      onClick={(event) => {
        if (dismissOnBackdrop && event.target === event.currentTarget) onDismiss();
      }}
    >
      {children}
    </dialog>
  );
}
