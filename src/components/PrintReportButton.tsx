"use client";

import React from "react";
import { Printer } from "lucide-react";
import { Button } from "@/components/ui/Button";

export function PrintReportButton() {
  return (
    <Button className="no-print" onClick={() => window.print()}>
      <Printer className="h-4 w-4" />
      Cetak / Simpan PDF
    </Button>
  );
}
