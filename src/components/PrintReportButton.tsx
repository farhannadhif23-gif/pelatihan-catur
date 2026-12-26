"use client";

import React from "react";
import { Printer } from "lucide-react";

export function PrintReportButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="no-print inline-flex min-h-[38px] items-center gap-1.5 rounded-md bg-[#c04954] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#a73a44]"
    >
      <Printer className="h-4 w-4" />
      Cetak / Simpan PDF
    </button>
  );
}
