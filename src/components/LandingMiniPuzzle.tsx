"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Chess, type PieceSymbol } from "chess.js";
import { CheckCircle2, RotateCcw } from "lucide-react";
import { ChessBoard } from "@/components/ChessBoard";

const MINI_FEN = "6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1";

export function LandingMiniPuzzle() {
  const [fen, setFen] = useState(MINI_FEN);
  const [solved, setSolved] = useState(false);
  const [hint, setHint] = useState(
    "Giliran Putih. Skakmat dalam satu langkah!"
  );
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(
    null
  );

  function handleMove(from: string, to: string, promotion?: PieceSymbol): boolean {
    if (solved) return false;
    try {
      const chess = new Chess(fen);
      const moved = chess.move({ from, to, promotion: promotion ?? "q" });
      if (!moved) return false;
      if (chess.isCheckmate()) {
        setFen(chess.fen());
        setLastMove({ from, to });
        setSolved(true);
        setHint("Skakmat Re8#! Benteng menguasai baris terakhir dan pion Hitam menutup jalan Raja.");
        return true;
      }
      setHint("Belum skakmat! Perhatikan baris paling belakang (baris 8) Raja Hitam.");
      return false;
    } catch {
      setHint("Langkah itu tidak sah. Pilih benteng putih dan coba petak lain.");
      return false;
    }
  }

  function reset() {
    setFen(MINI_FEN);
    setSolved(false);
    setLastMove(null);
    setHint("Giliran Putih. Skakmat dalam satu langkah!");
  }

  return (
    <div className="rounded-xl border border-ssci-border bg-white p-4 shadow-[0_18px_40px_-24px_rgba(22,27,38,0.35)] sm:p-5">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div>
          <p className="font-display text-sm font-bold text-ssci-ink">
            Skakmat dalam satu langkah
          </p>
          <p className="text-[13px] text-ssci-muted">
            Pilih benteng putih, lalu pilih petak tujuannya.
          </p>
        </div>
        {(solved || !hint.startsWith("Giliran Putih.")) && (
          <button
            type="button"
            onClick={reset}
            className="inline-flex min-h-9 items-center gap-1 rounded-md border border-ssci-border-strong bg-white px-2.5 py-1 text-[13px] font-semibold text-ssci-ink transition-colors duration-200 hover:bg-ssci-subtle-bg"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Ulangi
          </button>
        )}
      </div>

      <div className="mx-auto max-w-[340px]">
        <ChessBoard
          fen={fen}
          orientation="white"
          interactive={!solved}
          allowedColor="w"
          lastMove={lastMove}
          onMove={handleMove}
          sizeClass="w-full max-w-[340px]"
        />
      </div>

      <div
        className={`mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-[13px] font-medium transition-colors duration-200 ${
          solved
            ? "border-ssci-success-border bg-ssci-success-soft text-ssci-success"
            : "border-ssci-border bg-ssci-canvas text-ssci-muted"
        }`}
      >
        <span role="status" className="inline-flex min-h-9 items-center gap-1.5">
          {solved && <CheckCircle2 className="h-4 w-4 shrink-0" />}
          {hint}
        </span>
        {solved && (
          <Link
            href="/login?next=%2Flearn%3Ftab%3Dpuzzles"
            className="shrink-0 font-bold text-ssci-rose-ink underline-offset-4 transition-colors duration-200 hover:underline"
          >
            Masuk untuk lanjut →
          </Link>
        )}
      </div>
    </div>
  );
}
