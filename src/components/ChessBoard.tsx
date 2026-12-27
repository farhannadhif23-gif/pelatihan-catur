"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { ModalSurface } from "@/components/ModalSurface";
import { Chess, type Color, type PieceSymbol, type Square } from "chess.js";
import type { BoardArrow, BoardHighlight, BoardTheme } from "@/types/ssci";

export const BOARD_THEME_PALETTES: Record<
  BoardTheme,
  {
    label: string;
    light: string;
    dark: string;
    frame: string;
    coordOnLight: string;
    coordOnDark: string;
  }
> = {
  wood: {
    label: "Kayu Turnamen",
    light: "var(--illust-f0e4d2)",
    dark: "var(--illust-9c7252)",
    frame: "var(--illust-2b2420)",
    coordOnLight: "var(--illust-6e4e37)",
    coordOnDark: "var(--illust-f8efe3)",
  },
  green: {
    label: "Hijau Klub",
    light: "var(--illust-eeeed2)",
    dark: "var(--illust-658f4d)",
    frame: "var(--illust-263322)",
    coordOnLight: "var(--illust-446334)",
    coordOnDark: "var(--illust-f4f6e8)",
  },
  blue: {
    label: "Biru Akademi",
    light: "var(--illust-e6edf5)",
    dark: "var(--illust-5c7fa3)",
    frame: "var(--illust-1d2938)",
    coordOnLight: "var(--illust-3b5672)",
    coordOnDark: "var(--illust-f1f5f9)",
  },
};

interface ChessBoardProps {
  fen: string;
  orientation?: "white" | "black";
  interactive?: boolean;
  allowedColor?: Color | "both";
  arrows?: BoardArrow[];
  highlights?: BoardHighlight[];
  lastMove?: { from: string; to: string } | null;
  evalCp?: number | null;
  showEvalBar?: boolean;
  hideCoordinates?: boolean;
  boardTheme?: BoardTheme;
  onMove?: (from: string, to: string, promotion?: PieceSymbol) => boolean | void;
  onSquareClick?: (square: string) => void;
  sizeClass?: string;
}

const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"];
const RANKS = ["8", "7", "6", "5", "4", "3", "2", "1"];
// Stable defaults: a fresh [] per render would defeat the board's memoisation.
const NO_ARROWS: BoardArrow[] = [];
const NO_HIGHLIGHTS: BoardHighlight[] = [];

const PIECE_NAMES: Record<PieceSymbol, string> = {
  p: "Pion", n: "Kuda", b: "Gajah", r: "Benteng", q: "Menteri", k: "Raja",
};

const ARROW_COLORS: Record<NonNullable<BoardArrow["color"]>, string> = {
  green: "var(--illust-059669)",
  orange: "var(--illust-ea580c)",
  red: "var(--illust-e11d48)",
  blue: "var(--illust-2563eb)",
  yellow: "var(--illust-d97706)",
};

const HIGHLIGHT_CLASSES: Record<BoardHighlight["color"], string> = {
  green: "bg-emerald-500/35 shadow-[inset_0_0_0_3px_var(--illust-059669)]",
  yellow: "bg-amber-300/45 shadow-[inset_0_0_0_3px_var(--illust-d97706)]",
  red: "bg-rose-500/40 shadow-[inset_0_0_0_3px_var(--illust-e11d48)]",
  blue: "bg-sky-500/35 shadow-[inset_0_0_0_3px_var(--illust-2563eb)]",
};

// Props are two short strings, so memo skips the 32 piece SVGs on every unrelated re-render
// (for example the 1 Hz game clock of the parent view).
export const PieceSvg = React.memo(function PieceSvg({
  type,
  color,
}: {
  type: PieceSymbol;
  color: Color;
}) {
  const fill = color === "w" ? "var(--illust-ffffff)" : "var(--illust-1e293b)";
  const stroke = "var(--illust-0f172a)";
  const detail = color === "w" ? "var(--illust-0f172a)" : "var(--illust-cbd5e1)";

  return (
    <svg
      viewBox="0 0 45 45"
      className="h-[84%] w-[84%] select-none drop-shadow-[0_2px_2px_rgba(15,23,42,0.22)]"
      aria-hidden="true"
    >
      {type === "p" && (
        <path
          d="M22.5 9c-2.21 0-4 1.79-4 4 0 .89.29 1.71.78 2.38C17.33 16.5 16 18.59 16 21c0 2.03.94 3.84 2.41 5.03-3 1.06-7.41 5.55-7.41 13.47h23c0-7.92-4.41-12.41-7.41-13.47 1.47-1.19 2.41-3 2.41-5.03 0-2.41-1.33-4.5-3.28-5.62.49-.67.78-1.49.78-2.38 0-2.21-1.79-4-4-4z"
          fill={fill}
          stroke={stroke}
          strokeWidth="2.1"
          strokeLinecap="round"
        />
      )}
      {type === "r" && (
        <g fill={fill} stroke={stroke} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M9 39h27v-3H9v3zM12 36v-4h21v4H12zM11 14V9h4v2h5V9h5v2h5V9h4v5" />
          <path d="M34 14l-3 3H14l-3-3" />
          <path d="M31 17v12.5H14V17" />
          <path d="M31 29.5l1.5 2.5h-20l1.5-2.5" />
          <path d="M14 17h17" stroke={detail} strokeWidth="1.5" />
          <path d="M14 29.5h17" stroke={detail} strokeWidth="1.5" />
        </g>
      )}
      {type === "n" && (
        <g fill={fill} stroke={stroke} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M22 10c10.5 1 16.5 8 16 29H15c0-9 10-6.5 8-21" />
          <path d="M24 18c.38 2.91-5.55 7.37-8 9-3 2-2.82 4.34-5 4-1.042-.94 1.41-3.04 0-3-1 0 .19 1.23-1 2-1 0-4.003 1-4-4 0-2 6-12 6-12s1.89-1.9 2-3.5c-.73-.994-.5-2-.5-3 1-1 3 2.5 3 2.5h2s.78-1.992 2.5-3c1 0 1 3 1 3" />
          <circle cx="15" cy="15.5" r="1.4" fill={detail} stroke="none" />
          <path d="M9.5 25.5a.5.5 0 1 1-1 0 .5.5 0 1 1 1 0z" fill={detail} stroke="none" />
        </g>
      )}
      {type === "b" && (
        <g fill={fill} stroke={stroke} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M9 36c3.39-.97 10.11.43 13.5-2 3.39 2.43 10.11 1.03 13.5 2 0 0 1.65.54 3 2-.68.97-1.65.99-3 .5-3.39-.97-10.11.46-13.5-1-3.39 1.46-10.11.03-13.5 1-1.354.49-2.323.47-3-.5 1.354-1.94 3-2 3-2z" />
          <path d="M15 32c2.5 2.5 12.5 2.5 15 0 .5-1.5 0-2 0-2 0-2.5-2.5-4-2.5-4 5.5-1.5 6-11.5-5-15.5-11 4-10.5 14-5 15.5 0 0-2.5 1.5-2.5 4 0 0-.5.5 0 2z" />
          <circle cx="22.5" cy="8" r="2.5" />
          <path d="M17.5 26h10M15 30h15M22.5 15.5v5M20 18h5" stroke={detail} strokeWidth="1.7" />
        </g>
      )}
      {type === "q" && (
        <g fill={fill} stroke={stroke} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="6" cy="12" r="2.3" />
          <circle cx="14" cy="9" r="2.3" />
          <circle cx="22.5" cy="8" r="2.3" />
          <circle cx="31" cy="9" r="2.3" />
          <circle cx="39" cy="12" r="2.3" />
          <path d="M9 26c8.5-1.5 21-1.5 27 0l2.5-12.5L31 25l-.3-14.1-5.2 13.6-3-14.5-3 14.5-5.2-13.6L14 25 6.5 13.5 9 26z" />
          <path d="M9 26c0 2 1.5 2 2.5 4 1 1.5 1 1 .5 3.5-1.5 1-1.5 2.5-1.5 2.5-1.5 1.5.5 2.5.5 2.5 6.5 1 16.5 1 23 0 0 0 1.5-1 0-2.5 0 0 .5-1.5-1-2.5-.5-2.5-.5-2 .5-3.5 1-2 2.5-2 2.5-4-8.5-1.5-18.5-1.5-27 0z" />
          <path d="M11.5 30c3.5-1 18.5-1 22 0M12 33.5c6-1 15-1 21 0" stroke={detail} strokeWidth="1.6" />
        </g>
      )}
      {type === "k" && (
        <g fill={fill} stroke={stroke} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M22.5 11.63V6M20 8h5" />
          <path d="M22.5 25s4.5-7.5 3-10.5c0 0-1-2.5-3-2.5s-3 2.5-3 2.5c-1.5 3 3 10.5 3 10.5" />
          <path d="M11.5 37c5.5 3.5 15.5 3.5 21 0v-7s9-4.5 6-10.5c-4-6.5-13.5-3.5-16 4V27v-3.5c-3.5-7.5-13-10.5-16-4-3 6 5 10 5 10V37z" />
          <path d="M11.5 30c5.5-3 15.5-3 21 0M11.5 33.5c5.5-3 15.5-3 21 0" stroke={detail} strokeWidth="1.6" />
        </g>
      )}
    </svg>
  );
});

function squareToPercent(sq: string, orientation: "white" | "black") {
  const fileIdx = sq.charCodeAt(0) - 97;
  const rankNum = Number(sq[1]);
  const col = orientation === "white" ? fileIdx : 7 - fileIdx;
  const row = orientation === "white" ? 8 - rankNum : rankNum - 1;
  return {
    x: col * 100 + 50,
    y: row * 100 + 50,
  };
}

function sameLastMove(
  a: ChessBoardProps["lastMove"],
  b: ChessBoardProps["lastMove"]
) {
  if (a === b) return true;
  if (!a || !b) return false;
  return a.from === b.from && a.to === b.to;
}

function sameArrows(a: BoardArrow[] | undefined, b: BoardArrow[] | undefined) {
  const left = a ?? NO_ARROWS;
  const right = b ?? NO_ARROWS;
  if (left === right) return true;
  if (left.length !== right.length) return false;
  return left.every(
    (arrow, i) =>
      arrow.from === right[i]?.from &&
      arrow.to === right[i]?.to &&
      arrow.color === right[i]?.color
  );
}

function sameHighlights(
  a: BoardHighlight[] | undefined,
  b: BoardHighlight[] | undefined
) {
  const left = a ?? NO_HIGHLIGHTS;
  const right = b ?? NO_HIGHLIGHTS;
  if (left === right) return true;
  if (left.length !== right.length) return false;
  return left.every(
    (item, i) => item.square === right[i]?.square && item.color === right[i]?.color
  );
}

function chessBoardPropsAreEqual(prev: ChessBoardProps, next: ChessBoardProps) {
  return (
    prev.fen === next.fen &&
    prev.orientation === next.orientation &&
    prev.interactive === next.interactive &&
    prev.allowedColor === next.allowedColor &&
    prev.evalCp === next.evalCp &&
    prev.showEvalBar === next.showEvalBar &&
    prev.hideCoordinates === next.hideCoordinates &&
    prev.boardTheme === next.boardTheme &&
    prev.sizeClass === next.sizeClass &&
    sameLastMove(prev.lastMove, next.lastMove) &&
    sameArrows(prev.arrows, next.arrows) &&
    sameHighlights(prev.highlights, next.highlights)
  );
}

// Memoised so a parent re-render with unchanged props (a clock tick, a toast) leaves all 64
// squares alone. Handler identity is ignored; the latest callbacks are read from refs.
export const ChessBoard = React.memo(function ChessBoard({
  fen,
  orientation = "white",
  interactive = true,
  allowedColor = "both",
  arrows = NO_ARROWS,
  highlights = NO_HIGHLIGHTS,
  lastMove = null,
  evalCp = null,
  showEvalBar = false,
  hideCoordinates = false,
  boardTheme = "wood",
  onMove,
  onSquareClick,
  sizeClass = "w-full max-w-[490px]",
}: ChessBoardProps) {
  const palette = BOARD_THEME_PALETTES[boardTheme] ?? BOARD_THEME_PALETTES.wood;
  const squares = useRef<Partial<Record<Square, HTMLButtonElement>>>({});
  const onMoveRef = useRef(onMove);
  const onSquareClickRef = useRef(onSquareClick);
  onMoveRef.current = onMove;
  onSquareClickRef.current = onSquareClick;
  const [focusedSquare, setFocusedSquare] = useState<Square>(orientation === "white" ? "a8" : "h1");
  const [selectedSq, setSelectedSq] = useState<Square | null>(null);
  const [dragFrom, setDragFrom] = useState<Square | null>(null);
  const [pendingPromotion, setPendingPromotion] = useState<{
    from: Square;
    to: Square;
    color: Color;
  } | null>(null);

  // Always clear stale square selection / promotion modal when FEN changes!
  useEffect(() => {
    setSelectedSq(null);
    setDragFrom(null);
    setPendingPromotion(null);
  }, [fen]);

  const isEmptyTrainingBoard = fen.trim().startsWith("8/8/8/8/8/8/8/8");

  const { chess, fenError } = useMemo(() => {
    if (isEmptyTrainingBoard) {
      return { chess: new Chess(), fenError: null as string | null };
    }
    try {
      return { chess: new Chess(fen), fenError: null as string | null };
    } catch (err) {
      return {
        chess: new Chess(),
        fenError:
          err instanceof Error
            ? `Posisi FEN tidak valid (${err.message})`
            : "Posisi FEN tidak valid.",
      };
    }
  }, [fen, isEmptyTrainingBoard]);

  const legalTargets = useMemo(() => {
    if (isEmptyTrainingBoard || !selectedSq || !interactive) {
      return new Map<string, boolean>();
    }
    const moves = chess.moves({ square: selectedSq, verbose: true });
    const map = new Map<string, boolean>();
    for (const m of moves) {
      map.set(m.to, Boolean(m.captured));
    }
    return map;
  }, [chess, selectedSq, interactive, isEmptyTrainingBoard]);

  const checkedKingSq = useMemo(() => {
    if (isEmptyTrainingBoard) return null;
    try {
      if (!chess.inCheck()) return null;
    } catch {
      return null;
    }
    const turn = chess.turn();
    const board = chess.board();
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const p = board[r][c];
        if (p && p.type === "k" && p.color === turn) {
          return `${FILES[c]}${8 - r}`;
        }
      }
    }
    return null;
  }, [chess, isEmptyTrainingBoard]);

  const highlightMap = useMemo(() => {
    const map = new Map<string, BoardHighlight["color"]>();
    for (const h of highlights) map.set(h.square, h.color);
    return map;
  }, [highlights]);

  const displayRanks = orientation === "white" ? RANKS : [...RANKS].reverse();
  const displayFiles = orientation === "white" ? FILES : [...FILES].reverse();

  function moveFocus(event: React.KeyboardEvent<HTMLButtonElement>, row: number, column: number) {
    const offsets: Record<string, [number, number]> = {
      ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0],
    };
    const offset = offsets[event.key];
    if (!offset) return;
    event.stopPropagation();
    event.preventDefault();
    const rank = displayRanks[row + offset[0]];
    const file = displayFiles[column + offset[1]];
    if (rank && file) squares.current[(file + rank) as Square]?.focus();
  }

  function canMoveColor(color: Color) {
    if (!interactive) return false;
    if (allowedColor !== "both" && color !== allowedColor) return false;
    return color === chess.turn();
  }

  function attemptMove(from: Square, to: Square) {
    const legal = chess
      .moves({ square: from, verbose: true })
      .filter((m) => m.to === to);
    if (legal.length === 0) return false;

    const isPromo = legal.some((m) => Boolean(m.promotion));
    if (isPromo) {
      const piece = chess.get(from);
      setPendingPromotion({ from, to, color: piece?.color ?? "w" });
      setSelectedSq(null);
      return true;
    }

    setSelectedSq(null);
    onMoveRef.current?.(from, to);
    return true;
  }

  function handleSquareTap(sq: Square) {
    if (onSquareClickRef.current) {
      onSquareClickRef.current(sq);
    }
    if (!interactive) return;

    const piece = chess.get(sq);

    if (selectedSq) {
      if (selectedSq === sq) {
        setSelectedSq(null);
        return;
      }
      if (legalTargets.has(sq)) {
        attemptMove(selectedSq, sq);
        return;
      }
    }

    if (piece && canMoveColor(piece.color)) {
      setSelectedSq(sq);
    } else {
      setSelectedSq(null);
    }
  }

  const whiteEvalPct = useMemo(() => {
    if (evalCp === null || evalCp === undefined) return 50;
    const clamped = Math.max(-900, Math.min(900, evalCp));
    const pct = 50 + (clamped / 900) * 46;
    return Math.max(5, Math.min(95, pct));
  }, [evalCp]);

  const evalLabel = useMemo(() => {
    if (evalCp === null || evalCp === undefined) return "0.0";
    if (Math.abs(evalCp) > 50000) return evalCp > 0 ? "+M" : "-M";
    const val = (evalCp / 100).toFixed(1);
    return evalCp > 0 ? `+${val}` : val;
  }, [evalCp]);

  return (
    <div className={`flex items-stretch gap-3 ${sizeClass}`}>
      {showEvalBar && (() => {
        const isWhiteAdvantage = (evalCp ?? 0) >= 0;
        // White orientation: Black dark bar on TOP, White light bar on BOTTOM.
        // Black orientation: White light bar on TOP, Black dark bar on BOTTOM!
        const topIsWhite = orientation === "black";
        const topHeightPct = topIsWhite ? whiteEvalPct : 100 - whiteEvalPct;
        const labelAtTop = topIsWhite ? isWhiteAdvantage : !isWhiteAdvantage;
        const labelOnLight = isWhiteAdvantage;
        return (
          <div
            className="relative flex w-7 shrink-0 flex-col overflow-hidden rounded-lg border border-ssci-border-strong"
            style={{ backgroundColor: topIsWhite ? "var(--illust-1e2430)" : "var(--illust-f5f2ed)" }}
            role="meter"
            aria-valuemin={-900}
            aria-valuemax={900}
            aria-valuenow={Math.max(-900, Math.min(900, evalCp ?? 0))}
            title={`Evaluasi Mesin: ${evalLabel} (${isWhiteAdvantage ? "Putih unggul" : "Hitam unggul"})`}
            aria-label={`Eval bar ${evalLabel}`}
          >
            <div
              className="w-full transition-[height] duration-300"
              style={{
                height: `${topHeightPct}%`,
                backgroundColor: topIsWhite ? "var(--illust-f5f2ed)" : "var(--illust-1e2430)",
              }}
            />
            <div
              className="w-full flex-1"
              style={{
                backgroundColor: topIsWhite ? "var(--illust-1e2430)" : "var(--illust-f5f2ed)",
              }}
            />
            <span
              className={`pointer-events-none absolute left-1/2 -translate-x-1/2 font-mono text-[9px] font-bold tabular-nums ${
                labelAtTop ? "top-1.5" : "bottom-1.5"
              } ${labelOnLight ? "text-ssci-ink" : "text-white"}`}
            >
              {evalLabel}
            </span>
          </div>
        );
      })()}

      {/* Papan catur terkalibrasi FIDE (a1 gelap, h1 terang) */}
      <div
        className="relative aspect-square w-full rounded-xl border-2 p-1 shadow-sm"
        style={{ borderColor: palette.frame, backgroundColor: palette.frame }}
      >
        {fenError && (
          <div
            role="alert"
            className="absolute inset-x-3 top-3 z-50 rounded-md border border-ssci-danger-border bg-ssci-danger-soft px-3 py-2 text-xs font-semibold text-ssci-danger shadow-sm"
          >
            {fenError}
          </div>
        )}
        <div className="relative h-full w-full overflow-hidden rounded-lg">
          <div className="grid h-full w-full grid-cols-8 grid-rows-8">
            {displayRanks.map((rank, rIdx) =>
              displayFiles.map((file, fIdx) => {
                const sq = `${file}${rank}` as Square;
                // FIDE standard: fileIndex (a=0..h=7) + rankIndex (1=0..8=7) even => dark (a1 & h8 dark; h1 & a8 light)
                const isLight =
                  (FILES.indexOf(file) + (Number(rank) - 1)) % 2 === 1;
                const piece = isEmptyTrainingBoard ? undefined : chess.get(sq);
                const isSelected = selectedSq === sq;
                const isTarget = legalTargets.has(sq);
                const isCaptureTarget = legalTargets.get(sq) === true;
                const isLast =
                  lastMove && (lastMove.from === sq || lastMove.to === sq);
                const customHighlight = highlightMap.get(sq);
                const isKingInCheck = checkedKingSq === sq;

                return (
                  <button
                    key={sq}
                    type="button"
                    data-chess-square=""
                    ref={(element) => {
                      if (element) squares.current[sq] = element;
                      else delete squares.current[sq];
                    }}
                    tabIndex={focusedSquare === sq ? 0 : -1}
                    onFocus={() => setFocusedSquare(sq)}
                    onKeyDown={(event) => moveFocus(event, rIdx, fIdx)}
                    onClick={() => handleSquareTap(sq)}
                    onDragOver={(e) => {
                      if (interactive) e.preventDefault();
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (dragFrom && dragFrom !== sq) {
                        attemptMove(dragFrom, sq);
                      }
                      setDragFrom(null);
                    }}
                    className="relative box-border flex items-center justify-center overflow-hidden p-0 transition-colors focus-visible:z-30 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ssci-rose"
                    style={{
                      backgroundColor: isLight ? palette.light : palette.dark,
                    }}
                    aria-label={`Kotak ${sq}, ${piece ? PIECE_NAMES[piece.type] + (piece.color === "w" ? " Putih" : " Hitam") : "kosong"}`}
                    aria-pressed={interactive ? isSelected : undefined}
                  >
                    {/* Last move tint */}
                    {isLast && (
                      <span className="pointer-events-none absolute inset-0 bg-[var(--illust-fde047)]/45" />
                    )}

                    {/* Custom lesson/coach highlight */}
                    {customHighlight && (
                      <span
                        className={`pointer-events-none absolute inset-0 ${HIGHLIGHT_CLASSES[customHighlight]}`}
                      />
                    )}

                    {/* Selected square */}
                    {isSelected && (
                      <span className="pointer-events-none absolute inset-0 bg-[var(--illust-fde047)]/55 shadow-[inset_0_0_0_3px_var(--illust-0f172a)]" />
                    )}

                    {/* Check alert glow */}
                    {isKingInCheck && (
                      <span className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle,rgba(225,29,72,0.85)_0%,rgba(225,29,72,0.18)_75%)]" />
                    )}

                    {/* Coordinates */}
                    {!hideCoordinates && fIdx === 0 && (
                      <span
                        className="pointer-events-none absolute left-1 top-0.5 font-mono text-[10px] font-bold leading-none"
                        style={{
                          color: isLight ? palette.coordOnLight : palette.coordOnDark,
                        }}
                      >
                        {rank}
                      </span>
                    )}
                    {!hideCoordinates && rIdx === 7 && (
                      <span
                        className="pointer-events-none absolute bottom-0.5 right-1 font-mono text-[10px] font-bold leading-none"
                        style={{
                          color: isLight ? palette.coordOnLight : palette.coordOnDark,
                        }}
                      >
                        {file}
                      </span>
                    )}

                    {/* Piece */}
                    {piece && (
                      <div
                        draggable={canMoveColor(piece.color)}
                        onDragStart={() => {
                          if (canMoveColor(piece.color)) {
                            setDragFrom(sq);
                            setSelectedSq(sq);
                          }
                        }}
                        onDragEnd={() => setDragFrom(null)}
                        className={`relative z-10 flex h-full w-full items-center justify-center ${
                          canMoveColor(piece.color)
                            ? "cursor-grab active:cursor-grabbing"
                            : "cursor-default"
                        }`}
                      >
                        <PieceSvg type={piece.type} color={piece.color} />
                      </div>
                    )}

                    {/* Legal move indicator */}
                    {isTarget && !isCaptureTarget && (
                      // unslop-anything-ignore status-dot
                      <span className="pointer-events-none relative z-20 h-3.5 w-3.5 rounded-full bg-ssci-ink/30" />
                    )}
                    {isTarget && isCaptureTarget && (
                      <span className="pointer-events-none absolute inset-1.5 z-20 rounded-full border-[4px] border-ssci-ink/40" />
                    )}
                  </button>
                );
              })
            )}
          </div>

          {/* SVG Arrows Overlay */}
          {arrows.length > 0 && (
            <svg
              viewBox="0 0 800 800"
              className="pointer-events-none absolute inset-0 z-30 h-full w-full"
            >
              {arrows.map((arrow, idx) => {
                const p1 = squareToPercent(arrow.from, orientation);
                const p2 = squareToPercent(arrow.to, orientation);
                const dx = p2.x - p1.x;
                const dy = p2.y - p1.y;
                const len = Math.hypot(dx, dy);
                if (len < 1) return null;
                const ux = dx / len;
                const uy = dy / len;
                const startX = p1.x + ux * 16;
                const startY = p1.y + uy * 16;
                const tipX = p2.x - ux * 10;
                const tipY = p2.y - uy * 10;
                const headLen = 36;
                const headWidth = 22;
                const baseX = tipX - ux * headLen;
                const baseY = tipY - uy * headLen;
                const px = -uy;
                const py = ux;
                const fill = ARROW_COLORS[arrow.color ?? "green"];

                return (
                  <g key={`${arrow.from}-${arrow.to}-${idx}`} opacity="0.9">
                    <line
                      x1={startX}
                      y1={startY}
                      x2={baseX}
                      y2={baseY}
                      stroke={fill}
                      strokeWidth="16"
                      strokeLinecap="round"
                    />
                    <polygon
                      points={`${tipX},${tipY} ${baseX + px * headWidth},${
                        baseY + py * headWidth
                      } ${baseX - px * headWidth},${baseY - py * headWidth}`}
                      fill={fill}
                    />
                  </g>
                );
              })}
            </svg>
          )}

          {/* Pawn Promotion Picker */}
          {pendingPromotion && (
            <ModalSurface label="Pilih Promosi Pion" onDismiss={() => setPendingPromotion(null)} className="max-w-xs">
              <div className="p-4">
                <p className="mb-3 text-center text-sm font-bold text-ssci-ink">
                  Pilih Promosi Pion
                </p>
                <div className="flex flex-wrap justify-center gap-2">
                  {(["q", "r", "b", "n"] as PieceSymbol[]).map((promo) => (
                    <button
                      key={promo}
                      type="button"
                      aria-label={`Promosi ke ${PIECE_NAMES[promo]}`}
                      data-initial-focus={promo === "q" ? true : undefined}
                      onClick={() => {
                        onMoveRef.current?.(pendingPromotion.from, pendingPromotion.to, promo);
                        setPendingPromotion(null);
                      }}
                      className="flex h-14 w-14 items-center justify-center rounded-lg border border-ssci-border-strong bg-ssci-bg transition-colors hover:border-ssci-rose hover:bg-ssci-rose-soft"
                    >
                      <PieceSvg type={promo} color={pendingPromotion.color} />
                    </button>
                  ))}
                </div>
              </div>
            </ModalSurface>
          )}
        </div>
      </div>
    </div>
  );
}, chessBoardPropsAreEqual);
