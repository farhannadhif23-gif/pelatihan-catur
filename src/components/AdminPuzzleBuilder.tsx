"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Chess, type Color, type PieceSymbol } from "chess.js";
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Cpu,
  DownloadCloud,
  Eraser,
  FlipVertical,
  Play,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Undo2,
  X,
  XCircle,
} from "lucide-react";
import { ChessBoard, PieceSvg } from "@/components/ChessBoard";
import { Button } from "@/components/ui/Button";
import {
  validatePuzzleFide,
  verifyPuzzleWithStockfishData,
  type TacticalVerificationResult,
} from "@/lib/puzzle-validator";
import { evaluateWithStockfish } from "@/lib/stockfish-client";
import { useSsci } from "@/lib/store";
import {
  PUZZLE_THEME_LABELS,
  type PuzzleTheme,
  type TacticalPuzzle,
} from "@/types/ssci";

const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"];
const RANKS = ["8", "7", "6", "5", "4", "3", "2", "1"];

type PaletteTool =
  | { kind: "piece"; color: Color; type: PieceSymbol }
  | { kind: "eraser" };

const WHITE_PIECES: PieceSymbol[] = ["k", "q", "r", "b", "n", "p"];
const BLACK_PIECES: PieceSymbol[] = ["k", "q", "r", "b", "n", "p"];

type BoardMatrix = Record<string, { color: Color; type: PieceSymbol }>;

function fenToMatrix(fen: string): BoardMatrix {
  const map: BoardMatrix = {};
  const placement = fen.trim().split(/\s+/)[0] ?? "";
  const rows = placement.split("/");
  if (rows.length !== 8) return map;

  for (let r = 0; r < 8; r++) {
    let f = 0;
    for (const ch of rows[r]) {
      if (ch >= "1" && ch <= "8") {
        f += Number(ch);
      } else {
        const isWhite = ch === ch.toUpperCase();
        const type = ch.toLowerCase() as PieceSymbol;
        if (f < 8 && "pnbrqk".includes(type)) {
          map[`${FILES[f]}${8 - r}`] = {
            color: isWhite ? "w" : "b",
            type,
          };
        }
        f++;
      }
    }
  }
  return map;
}

function sanitizeCastlingForMatrix(matrix: BoardMatrix, raw: string): string {
  if (!raw || raw === "-") return "-";
  let out = "";
  const wk = matrix["e1"]?.color === "w" && matrix["e1"]?.type === "k";
  const bk = matrix["e8"]?.color === "b" && matrix["e8"]?.type === "k";
  if (wk && raw.includes("K") && matrix["h1"]?.color === "w" && matrix["h1"]?.type === "r") out += "K";
  if (wk && raw.includes("Q") && matrix["a1"]?.color === "w" && matrix["a1"]?.type === "r") out += "Q";
  if (bk && raw.includes("k") && matrix["h8"]?.color === "b" && matrix["h8"]?.type === "r") out += "k";
  if (bk && raw.includes("q") && matrix["a8"]?.color === "b" && matrix["a8"]?.type === "r") out += "q";
  return out || "-";
}

function matrixToFen(
  matrix: BoardMatrix,
  turn: Color,
  castlingRights: string,
  enPassantSq: string
): string {
  const rows: string[] = [];
  for (let r = 0; r < 8; r++) {
    let rowStr = "";
    let empty = 0;
    for (let f = 0; f < 8; f++) {
      const sq = `${FILES[f]}${8 - r}`;
      const p = matrix[sq];
      if (!p) {
        empty++;
      } else {
        if (empty > 0) {
          rowStr += String(empty);
          empty = 0;
        }
        rowStr += p.color === "w" ? p.type.toUpperCase() : p.type;
      }
    }
    if (empty > 0) rowStr += String(empty);
    rows.push(rowStr);
  }

  const safeCastling = sanitizeCastlingForMatrix(matrix, castlingRights);
  const safeEp = /^[a-h][36]$/.test(enPassantSq) ? enPassantSq : "-";
  return `${rows.join("/")} ${turn} ${safeCastling} ${safeEp} 0 1`;
}

function extractPgnFenHeader(pgn: string): string | null {
  const m = pgn.match(/\[FEN\s+"([^"]+)"\]/i);
  return m ? m[1].trim() : null;
}

interface AdminPuzzleBuilderProps {
  actorName?: string;
  editingPuzzle?: TacticalPuzzle | null;
  onCancelEdit?: () => void;
  onPublished?: (puzzleTitle: string) => void;
  onDraftChange?: (dirty: boolean) => void;
}

const DEFAULT_FEN = "6k1/5ppp/8/8/8/8/3Q1PPP/4R1K1 w - - 0 1";

export function AdminPuzzleBuilder({
  actorName = "Admin SSCI",
  editingPuzzle = null,
  onCancelEdit,
  onPublished,
  onDraftChange,
}: AdminPuzzleBuilderProps) {
  const { puzzles, boardTheme, createCustomPuzzle, updatePuzzle, addAuditLog } =
    useSsci();

  const [mode, setMode] = useState<"setup" | "record">("setup");
  const [orientation, setOrientation] = useState<"white" | "black">("white");
  const [matrix, setMatrix] = useState<BoardMatrix>(() =>
    fenToMatrix(DEFAULT_FEN)
  );
  const [turn, setTurn] = useState<Color>("w");
  const [castlingRights, setCastlingRights] = useState<string>("-");
  const [enPassantSq, setEnPassantSq] = useState<string>("-");
  const [selectedTool, setSelectedTool] = useState<PaletteTool>({
    kind: "piece",
    color: "w",
    type: "q",
  });
  const [dragPieceFromSq, setDragPieceFromSq] = useState<string | null>(null);

  // Solution recording state
  const [recordedMoves, setRecordedMoves] = useState<string[]>(["d2d8"]);
  const [recordBoardFen, setRecordBoardFen] = useState<string>(DEFAULT_FEN);

  // Metadata
  const [title, setTitle] = useState("Skakmat Baris Belakang Menteri");
  const [theme, setTheme] = useState<PuzzleTheme>("mateIn1");
  const [difficulty, setDifficulty] = useState<
    "Pemula" | "Dasar" | "Menengah" | "Mahir"
  >("Pemula");
  const [rating, setRating] = useState(750);
  const [hintText, setHintText] = useState(
    "Perhatikan Menteri Putih di d2 — baris ke-8 terbuka lebar!"
  );
  const [explanationText, setExplanationText] = useState(
    "Qd8# adalah Skakmat Baris Belakang karena Raja Hitam terjebak oleh tiga pionnya sendiri."
  );
  const [status, setStatus] = useState<"published" | "draft" | "needs_review">(
    "published"
  );
  const [sourceTag, setSourceTag] = useState<
    "ssci_custom" | "lichess_cc0" | "chesscom"
  >("ssci_custom");
  const [sourceId, setSourceId] = useState<string | undefined>(undefined);

  // Import, Curated Catalog & Verification
  const [fenInput, setFenInput] = useState(DEFAULT_FEN);
  const [pgnInput, setPgnInput] = useState("");
  const [lichessIdInput, setLichessIdInput] = useState("");
  const [importing, setImporting] = useState(false);
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [catalogTheme, setCatalogTheme] = useState<string>("all");
  const [catalogItems, setCatalogItems] = useState<
    Array<Omit<TacticalPuzzle, "id">>
  >([]);
  const [catalogLoading, setCatalogLoading] = useState(false);

  const [checkingEngine, setCheckingEngine] = useState(false);
  const [tacticalResult, setTacticalResult] =
    useState<TacticalVerificationResult | null>(null);
  const [notice, setNotice] = useState<{
    type: "ok" | "err" | "warn";
    text: string;
  } | null>(null);

  const currentStartFen = useMemo(
    () => matrixToFen(matrix, turn, castlingRights, enPassantSq),
    [matrix, turn, castlingRights, enPassantSq]
  );

  // Layer 1 live FIDE validation
  const fideResult = useMemo(
    () => validatePuzzleFide(currentStartFen, recordedMoves),
    [currentStartFen, recordedMoves]
  );

  const syncFromFen = useCallback((nextFen: string, nextMoves: string[] = [], markDirty = true) => {
    if (markDirty) onDraftChange?.(true);
    const clean = nextFen.trim();
    const parts = clean.split(/\s+/);
    const nextTurn: Color = parts[1] === "b" ? "b" : "w";
    const nextCastling = parts[2] || "-";
    const nextEp = parts[3] && /^[a-h][36]$/.test(parts[3]) ? parts[3] : "-";
    const nextMat = fenToMatrix(clean);
    setMatrix(nextMat);
    setTurn(nextTurn);
    setCastlingRights(sanitizeCastlingForMatrix(nextMat, nextCastling));
    setEnPassantSq(nextEp);
    setOrientation(nextTurn === "w" ? "white" : "black");
    setFenInput(clean);
    setRecordedMoves(nextMoves);
    setRecordBoardFen(clean);
    setTacticalResult(null);
  }, [onDraftChange]);

  // Hydrate editor whenever editingPuzzle changes
  useEffect(() => {
    if (!editingPuzzle) return;
    setMode("setup");
    setTitle(editingPuzzle.title);
    setTheme(editingPuzzle.theme);
    setDifficulty(editingPuzzle.difficulty ?? "Menengah");
    setRating(editingPuzzle.rating);
    setHintText(editingPuzzle.hint);
    setExplanationText(editingPuzzle.explanation);
    setStatus(editingPuzzle.status ?? "published");
    setSourceTag(editingPuzzle.source);
    setSourceId(editingPuzzle.sourceId);
    syncFromFen(editingPuzzle.fen, editingPuzzle.moves, false);
    setNotice({
      type: "warn",
      text: `Mode Edit aktif untuk "${editingPuzzle.title}". Ubah posisi/solusi, cek Stockfish, lalu klik Simpan Perubahan.`,
    });
  }, [editingPuzzle, syncFromFen]);

  function applyMatrixMutation(next: BoardMatrix) {
    onDraftChange?.(true);
    const safeCastling = sanitizeCastlingForMatrix(next, castlingRights);
    const nextFen = matrixToFen(next, turn, safeCastling, "-");
    setMatrix(next);
    setCastlingRights(safeCastling);
    setEnPassantSq("-");
    setFenInput(nextFen);
    setRecordBoardFen(nextFen);
    setRecordedMoves([]);
    setTacticalResult(null);
  }

  function handleSetupSquareClick(sq: string) {
    setMode("setup");
    const next = { ...matrix };
    if (selectedTool.kind === "eraser") {
      delete next[sq];
    } else {
      const existing = next[sq];
      if (
        existing &&
        existing.color === selectedTool.color &&
        existing.type === selectedTool.type
      ) {
        delete next[sq];
      } else {
        next[sq] = { color: selectedTool.color, type: selectedTool.type };
      }
    }
    applyMatrixMutation(next);
  }

  function handleSetupDrop(targetSq: string, e: React.DragEvent) {
    e.preventDefault();
    const paletteData = e.dataTransfer.getData("application/x-ssci-piece");

    if (paletteData) {
      const [color, type] = paletteData.split(":") as [Color, PieceSymbol];
      const next = { ...matrix, [targetSq]: { color, type } };
      applyMatrixMutation(next);
      return;
    }

    if (dragPieceFromSq && dragPieceFromSq !== targetSq) {
      const piece = matrix[dragPieceFromSq];
      if (piece) {
        const next = { ...matrix };
        delete next[dragPieceFromSq];
        next[targetSq] = piece;
        applyMatrixMutation(next);
      }
    }
    setDragPieceFromSq(null);
  }

  function toggleCastlingFlag(flag: "K" | "Q" | "k" | "q") {
    const raw = castlingRights === "-" ? "" : castlingRights;
    const toggled = raw.includes(flag)
      ? raw.replace(flag, "")
      : `${raw}${flag}`;
    const ordered = ["K", "Q", "k", "q"]
      .filter((ch) => toggled.includes(ch))
      .join("");
    const safe = sanitizeCastlingForMatrix(matrix, ordered || "-");
    setCastlingRights(safe);
    const nf = matrixToFen(matrix, turn, safe, enPassantSq);
    setFenInput(nf);
    setRecordBoardFen(nf);
    setTacticalResult(null);
  }

  function enterRecordMode() {
    const startCheck = validatePuzzleFide(currentStartFen, ["a1a1"]);
    const baseValid = startCheck.checks
      .filter((c) => c.id !== "moves")
      .every((c) => c.passed);
    if (!baseValid) {
      setNotice({
        type: "err",
        text: "Perbaiki posisi papan dulu (Lapis 1 FIDE belum valid) sebelum merekam solusi.",
      });
      return;
    }
    setMode("record");
    const c = new Chess(currentStartFen);
    const validPrefix: string[] = [];
    for (const uci of recordedMoves) {
      try {
        const m = c.move({
          from: uci.slice(0, 2),
          to: uci.slice(2, 4),
          promotion: uci[4] as PieceSymbol | undefined,
        });
        if (m) validPrefix.push(uci);
      } catch {
        break;
      }
    }
    setRecordedMoves(validPrefix);
    setRecordBoardFen(c.fen());
    setNotice({
      type: "ok",
      text: "Mode Rekam Solusi aktif! Mainkan langkah benar siswa (dan balasan lawan bila multi-langkah) langsung di papan.",
    });
  }

  function handleRecordMove(from: string, to: string, promotion?: PieceSymbol) {
    onDraftChange?.(true);
    try {
      const c = new Chess(recordBoardFen);
      const m = c.move({ from, to, promotion: promotion ?? "q" });
      if (!m) return false;
      const uci = `${m.from}${m.to}${m.promotion ?? ""}`;
      setRecordBoardFen(c.fen());
      setRecordedMoves((prev) => [...prev, uci]);
      setTacticalResult(null);
      return true;
    } catch {
      return false;
    }
  }

  function handleUndoRecordedMove() {
    onDraftChange?.(true);
    if (recordedMoves.length === 0) return;
    const trimmed = recordedMoves.slice(0, -1);
    const c = new Chess(currentStartFen);
    for (const uci of trimmed) {
      c.move({
        from: uci.slice(0, 2),
        to: uci.slice(2, 4),
        promotion: uci[4] as PieceSymbol | undefined,
      });
    }
    setRecordedMoves(trimmed);
    setRecordBoardFen(c.fen());
    setTacticalResult(null);
  }

  async function runStockfishCheck() {
    if (!fideResult.valid || !fideResult.finalFen) {
      setNotice({
        type: "err",
        text: "Lapis 1 (Aturan FIDE) belum lulus — lengkapi posisi legal & minimal 1 langkah solusi.",
      });
      return null;
    }
    setCheckingEngine(true);
    try {
      // Pure Stockfish Layer-2 check: evaluate BEFORE, AFTER MOVE 1, and FINAL!
      const c1 = new Chess(currentStartFen);
      const m1 = recordedMoves[0];
      c1.move({
        from: m1.slice(0, 2),
        to: m1.slice(2, 4),
        promotion: m1[4] as PieceSymbol | undefined,
      });
      const fenAfterMove1 = c1.fen();

      const beforeSf = await evaluateWithStockfish(currentStartFen, 12, {
        moveTimeMs: 550,
      });

      const afterMove1Sf = c1.isCheckmate()
        ? {
            evalWhiteCp: fideResult.sideToMove === "w" ? 99000 : -99000,
            bestMoveUci: "",
            engineName: beforeSf.engineName,
          }
        : await evaluateWithStockfish(fenAfterMove1, 12, { moveTimeMs: 550 });

      const finalSf =
        recordedMoves.length === 1
          ? afterMove1Sf
          : fideResult.endsInCheckmate
          ? {
              evalWhiteCp: fideResult.sideToMove === "w" ? 99000 : -99000,
              bestMoveUci: "",
              engineName: beforeSf.engineName,
            }
          : await evaluateWithStockfish(fideResult.finalFen, 12, {
              moveTimeMs: 550,
            });

      const result = verifyPuzzleWithStockfishData(
        currentStartFen,
        recordedMoves,
        {
          evalBeforeBestWhiteCp: beforeSf.evalWhiteCp,
          bestMove1Uci: beforeSf.bestMoveUci,
          evalAfterMove1WhiteCp: afterMove1Sf.evalWhiteCp,
          oppRefutationUci: afterMove1Sf.bestMoveUci,
          evalFinalWhiteCp: finalSf.evalWhiteCp,
        }
      );

      setTacticalResult(result);
      setNotice({
        type:
          result.status === "pass"
            ? "ok"
            : result.status === "warning"
            ? "warn"
            : "err",
        text: `[${beforeSf.engineName} Depth 12] ${result.message}`,
      });
      return result;
    } finally {
      setCheckingEngine(false);
    }
  }

  function loadPuzzleIntoEditor(p: Omit<TacticalPuzzle, "id">) {
    setTitle(p.title);
    setTheme(p.theme);
    setDifficulty(p.difficulty ?? "Menengah");
    setRating(p.rating);
    setHintText(p.hint);
    setExplanationText(p.explanation);
    setSourceTag(p.source);
    setSourceId(p.sourceId);
    setMode("setup");
    syncFromFen(p.fen, p.moves);
  }

  async function handleOpenCatalog(nextTheme = catalogTheme) {
    setCatalogOpen(true);
    setCatalogLoading(true);
    try {
      const params = new URLSearchParams({ source: "catalog" });
      if (nextTheme !== "all") params.set("theme", nextTheme);
      const res = await fetch(`/api/puzzles/import?${params.toString()}`);
      if (res.ok) {
        const data = (await res.json()) as {
          items?: Array<Omit<TacticalPuzzle, "id">>;
          puzzles?: Array<Omit<TacticalPuzzle, "id">>;
        };
        setCatalogItems(data.items ?? data.puzzles ?? []);
      }
    } finally {
      setCatalogLoading(false);
    }
  }

  async function handleExternalImport(
    src: "lichess" | "chesscom" | "chesscom_random"
  ) {
    setImporting(true);
    setNotice(null);
    try {
      const params = new URLSearchParams({ source: src });
      if (src === "lichess" && lichessIdInput.trim()) {
        params.set("id", lichessIdInput.trim());
      }
      const res = await fetch(`/api/puzzles/import?${params.toString()}`);
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        puzzle?: Omit<TacticalPuzzle, "id">;
      };
      if (!res.ok || !data.ok || !data.puzzle) {
        setNotice({
          type: "err",
          text: data.error ?? "Gagal mengimpor puzzle eksternal.",
        });
        return;
      }

      const p = data.puzzle;
      if (
        p.sourceId &&
        puzzles.some(
          (existing) =>
            existing.sourceId === p.sourceId &&
            existing.id !== editingPuzzle?.id
        )
      ) {
        setNotice({
          type: "warn",
          text: `Puzzle "${p.title}" (${p.sourceId}) sudah ada di bank soal — tetap dimuat ke editor untuk ditinjau.`,
        });
      } else {
        setNotice({
          type: "ok",
          text: `Berhasil impor "${p.title}"! Jalankan Cek Taktis Stockfish lalu klik Publish.`,
        });
      }
      loadPuzzleIntoEditor(p);
    } catch {
      setNotice({
        type: "err",
        text: "Koneksi gagal saat mengambil puzzle dari API eksternal. Coba buka Katalog Kurasi offline.",
      });
    } finally {
      setImporting(false);
    }
  }

  function handleImportPgn() {
    if (!pgnInput.trim()) return;
    try {
      const customFen = extractPgnFenHeader(pgnInput);
      const c = new Chess();
      c.loadPgn(pgnInput.trim());
      const verbose = c.history({ verbose: true });
      if (verbose.length === 0) {
        setNotice({
          type: "err",
          text: "PGN kosong atau tidak berisi langkah.",
        });
        return;
      }
      const ucis = verbose.map((m) => `${m.from}${m.to}${m.promotion ?? ""}`);
      const startFen = customFen ?? new Chess().fen();
      syncFromFen(startFen, ucis);
      setSourceTag("ssci_custom");
      setSourceId(undefined);
      setNotice({
        type: "ok",
        text: `Berhasil impor ${ucis.length} langkah dari PGN${
          customFen ? " (dengan header [FEN] kustom)" : ""
        }!`,
      });
    } catch {
      setNotice({
        type: "err",
        text: "Format PGN tidak valid. Gunakan notasi standar (misal: 1. e4 e5 2. Nf3).",
      });
    }
  }

  async function handlePublish(e: React.FormEvent) {
    e.preventDefault();
    if (!fideResult.valid) {
      setNotice({
        type: "err",
        text: fideResult.errors[0] ?? "Puzzle belum lolos validasi FIDE.",
      });
      return;
    }

    let tac = tacticalResult;
    if (!tac) {
      tac = await runStockfishCheck();
    }

    if (status === "published" && tac && tac.status === "fail") {
      setNotice({
        type: "err",
        text: "Publish ditahan karena Stockfish mendeteksi blunder taktis pada solusi! Perbaiki solusi atau simpan sebagai Draft/Needs Review.",
      });
      return;
    }

    if (editingPuzzle) {
      updatePuzzle(editingPuzzle.id, {
        title: title.trim() || editingPuzzle.title,
        theme,
        difficulty,
        rating,
        fen: currentStartFen,
        moves: recordedMoves,
        orientation: turn === "w" ? "white" : "black",
        hint: hintText.trim(),
        explanation:
          explanationText.trim() || "Taktik kunci berhasil diselesaikan!",
        status,
        source: sourceTag,
        sourceId,
        engineEvalCp: tac?.evalAfterCp,
        isEngineVerified: tac?.status === "pass",
      });
      addAuditLog(
        actorName,
        "Edit Puzzle",
        `Memperbarui puzzle "${title.trim()}" (${PUZZLE_THEME_LABELS[theme].id}, status: ${status}).`
      );
      setNotice({
        type: "ok",
        text: `Perubahan puzzle "${title.trim()}" berhasil disimpan (${status})!`,
      });
      onPublished?.(title.trim());
      return;
    }

    if (sourceId && puzzles.some((p) => p.sourceId === sourceId)) {
      setNotice({
        type: "err",
        text: `Duplikat terdeteksi: puzzle dengan ID sumber ${sourceId} sudah tersimpan.`,
      });
      return;
    }

    createCustomPuzzle({
      title: title.trim() || "Puzzle Taktik SSCI",
      theme,
      difficulty,
      rating,
      fen: currentStartFen,
      moves: recordedMoves,
      orientation: turn === "w" ? "white" : "black",
      hint: hintText.trim(),
      explanation:
        explanationText.trim() || "Taktik kunci berhasil diselesaikan!",
      status,
      source: sourceTag,
      sourceId,
      engineEvalCp: tac?.evalAfterCp,
      isEngineVerified: tac?.status === "pass",
    });

    addAuditLog(
      actorName,
      "Publish Puzzle",
      `Menyimpan puzzle "${title.trim()}" (${PUZZLE_THEME_LABELS[theme].id}, sumber: ${sourceTag}, status: ${status}).`
    );

    setNotice({
      type: "ok",
      text: `Puzzle "${title.trim()}" berhasil disimpan (${status}) dengan atribusi ${sourceTag}!`,
    });
    onPublished?.(title.trim());
  }

  const displayRanks = orientation === "white" ? RANKS : [...RANKS].reverse();
  const displayFiles = orientation === "white" ? FILES : [...FILES].reverse();

  return (
    <div className="space-y-5" onChangeCapture={() => onDraftChange?.(true)}>
      {editingPuzzle && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-950">
          <span>
            Sedang mengedit puzzle: <strong>{editingPuzzle.title}</strong> (
            {editingPuzzle.id})
          </span>
          {onCancelEdit && (
            <button
              type="button"
              onClick={onCancelEdit}
              className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-white px-2.5 py-1 text-xs font-semibold text-amber-950 hover:bg-amber-100"
            >
              <X className="h-3.5 w-3.5" />
              Batal Edit / Buat Baru
            </button>
          )}
        </div>
      )}

      {/* External 1-Click Importers (Lichess, Chess.com & Offline Curated Catalog) */}
      <div className="rounded-xl border border-ssci-border bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-bold text-ssci-rose-ink">
              Import Cepat (Lichess, Chess.com &amp; Katalog Kurasi)
            </p>
            <p className="text-xs text-ssci-muted">
              Ambil puzzle terverifikasi FIDE dengan 1 klik — otomatis konversi
              ke FEN &amp; urutan solusi UCI.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              id="builder-lichess-id"
              aria-label="ID Puzzle Lichess (opsional)"
              type="text"
              value={lichessIdInput}
              onChange={(e) => setLichessIdInput(e.target.value)}
              placeholder="ID Lichess (opsional)"
              className="w-36 rounded-md border border-ssci-border-strong bg-ssci-canvas px-2.5 py-1.5 text-xs text-ssci-ink"
            />
            <button
              type="button"
              disabled={importing}
              onClick={() => handleExternalImport("lichess")}
              className="inline-flex items-center gap-1.5 rounded-md border border-ssci-border-strong bg-[var(--illust-f7f4f0)] px-3 py-1.5 text-xs font-semibold text-ssci-ink hover:bg-[var(--illust-ebe5dd)] disabled:opacity-50"
            >
              <DownloadCloud className="h-3.5 w-3.5 text-ssci-rose" />
              {lichessIdInput.trim() ? "Import Lichess ID" : "Lichess Daily"}
            </button>
            <button
              type="button"
              disabled={importing}
              onClick={() => handleExternalImport("chesscom")}
              className="inline-flex items-center gap-1.5 rounded-md border border-ssci-border-strong bg-[var(--illust-f7f4f0)] px-3 py-1.5 text-xs font-semibold text-ssci-ink hover:bg-[var(--illust-ebe5dd)] disabled:opacity-50"
            >
              <DownloadCloud className="h-3.5 w-3.5 text-ssci-success" />
              Chess.com Daily
            </button>
            <button
              type="button"
              disabled={importing}
              onClick={() => handleExternalImport("chesscom_random")}
              className="inline-flex items-center gap-1.5 rounded-md border border-ssci-border-strong bg-[var(--illust-f7f4f0)] px-3 py-1.5 text-xs font-semibold text-ssci-ink hover:bg-[var(--illust-ebe5dd)] disabled:opacity-50"
            >
              Chess.com Random
            </button>
            <button
              type="button"
              onClick={() =>
                catalogOpen ? setCatalogOpen(false) : handleOpenCatalog()
              }
              className="inline-flex items-center gap-1.5 rounded-md bg-ssci-ink px-3 py-1.5 text-xs font-semibold text-white hover:bg-ssci-ink-hover"
            >
              <BookOpen className="h-3.5 w-3.5" />
              Katalog Kurasi
            </button>
          </div>
        </div>

        {catalogOpen && (
          <div className="mt-4 border-t border-ssci-border pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <label
                  htmlFor="builder-catalog-theme"
                  className="text-xs font-semibold text-ssci-muted"
                >
                  Filter Tema:
                </label>
                <select
                  id="builder-catalog-theme"
                  value={catalogTheme}
                  onChange={(e) => {
                    setCatalogTheme(e.target.value);
                    handleOpenCatalog(e.target.value);
                  }}
                  className="rounded-md border border-ssci-border-strong bg-white px-2.5 py-1 text-xs text-ssci-ink"
                >
                  <option value="all">Semua Tema</option>
                  {(Object.keys(PUZZLE_THEME_LABELS) as PuzzleTheme[]).map(
                    (t) => (
                      <option key={t} value={t}>
                        {PUZZLE_THEME_LABELS[t].id}
                      </option>
                    )
                  )}
                </select>
              </div>
              <button
                type="button"
                onClick={() => setCatalogOpen(false)}
                className="text-xs font-semibold text-ssci-subtle hover:text-ssci-ink"
              >
                Tutup Katalog
              </button>
            </div>
            {catalogLoading ? (
              <p className="mt-3 text-xs text-ssci-subtle">
                Memuat katalog kurasi terverifikasi...
              </p>
            ) : catalogItems.length === 0 ? (
              <p className="mt-3 text-xs text-ssci-subtle">
                Tidak ada soal katalog untuk tema ini.
              </p>
            ) : (
              <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {catalogItems.map((item, idx) => (
                  <div
                    key={item.sourceId ?? `${item.title}-${idx}`}
                    className="flex items-center justify-between gap-2 rounded-lg border border-ssci-border bg-ssci-canvas p-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-bold text-ssci-ink">
                        {item.title}
                      </p>
                      <p className="text-xs text-ssci-subtle tabular-nums">
                        {PUZZLE_THEME_LABELS[item.theme].id} · ELO {item.rating}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        loadPuzzleIntoEditor(item);
                        setCatalogOpen(false);
                        setNotice({
                          type: "ok",
                          text: `Dimuat dari Katalog Kurasi: "${item.title}". Klik Cek Stockfish lalu Publish!`,
                        });
                      }}
                      className="shrink-0 rounded bg-ssci-rose px-2.5 py-1 text-xs font-semibold text-white hover:bg-ssci-rose-hover"
                    >
                      Muat
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {notice && (
        <div
          className={`flex items-center gap-2 rounded-lg border px-4 py-2.5 text-xs font-semibold ${
            notice.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : notice.type === "warn"
              ? "border-amber-200 bg-amber-50 text-amber-900"
              : "border-rose-200 bg-rose-50 text-rose-800"
          }`}
        >
          {notice.type === "ok" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertTriangle className="h-4 w-4 shrink-0" />
          )}
          <span>{notice.text}</span>
        </div>
      )}

      {/* Main 2-Column Builder */}
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(320px,470px)_1fr]">
        {/* Left: Visual Editor / Recorder Board */}
        <div className="space-y-3">
          {/* Mode Toggle */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex rounded-md border border-ssci-border-strong bg-white p-0.5">
              <button
                type="button"
                onClick={() => setMode("setup")}
                className={`rounded px-3 py-1.5 text-xs font-semibold ${
                  mode === "setup"
                    ? "bg-ssci-rose text-white"
                    : "text-ssci-muted hover:text-ssci-ink"
                }`}
              >
                1. Susun Bidak
              </button>
              <button
                type="button"
                onClick={enterRecordMode}
                className={`inline-flex items-center gap-1 rounded px-3 py-1.5 text-xs font-semibold ${
                  mode === "record"
                    ? "bg-ssci-success text-white"
                    : "text-ssci-muted hover:text-ssci-ink"
                }`}
              >
                <Play className="h-3 w-3 fill-current" />
                2. Rekam Solusi ({recordedMoves.length})
              </button>
            </div>

            <button
              type="button"
              onClick={() =>
                setOrientation((o) => (o === "white" ? "black" : "white"))
              }
              className="inline-flex items-center gap-1 rounded-md border border-ssci-border-strong bg-white px-2.5 py-1.5 text-xs font-semibold text-ssci-ink hover:bg-ssci-subtle-bg"
              title="Putar Papan"
            >
              <FlipVertical className="h-3.5 w-3.5" />
              Putar
            </button>
          </div>

          {mode === "setup" ? (
            <div className="space-y-3">
              {/* Piece Palette */}
              <div className="rounded-xl border border-ssci-border bg-white p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-1">
                    {WHITE_PIECES.map((type) => {
                      const active =
                        selectedTool.kind === "piece" &&
                        selectedTool.color === "w" &&
                        selectedTool.type === type;
                      return (
                        <button
                          key={`w-${type}`}
                          type="button"
                          draggable
                          onDragStart={(e) =>
                            e.dataTransfer.setData(
                              "application/x-ssci-piece",
                              `w:${type}`
                            )
                          }
                          onClick={() =>
                            setSelectedTool({ kind: "piece", color: "w", type })
                          }
                          className={`flex h-9 w-9 items-center justify-center rounded-md border ${
                            active
                              ? "border-ssci-rose bg-ssci-rose-soft shadow-[inset_0_0_0_1px_var(--illust-c04954)]"
                              : "border-ssci-border bg-ssci-canvas hover:bg-ssci-warn-border"
                          }`}
                          title={`Taruh Bidak Putih (${type.toUpperCase()})`}
                          aria-label={`Taruh Bidak Putih ${type.toUpperCase()}`}
                        >
                          <PieceSvg type={type} color="w" />
                        </button>
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedTool({ kind: "eraser" })}
                    className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-xs font-semibold ${
                      selectedTool.kind === "eraser"
                        ? "border-ssci-rose bg-ssci-rose text-white"
                        : "border-ssci-border-strong bg-white text-ssci-muted"
                    }`}
                  >
                    <Eraser className="h-3.5 w-3.5" />
                    Hapus
                  </button>
                </div>

                <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-1">
                    {BLACK_PIECES.map((type) => {
                      const active =
                        selectedTool.kind === "piece" &&
                        selectedTool.color === "b" &&
                        selectedTool.type === type;
                      return (
                        <button
                          key={`b-${type}`}
                          type="button"
                          draggable
                          onDragStart={(e) =>
                            e.dataTransfer.setData(
                              "application/x-ssci-piece",
                              `b:${type}`
                            )
                          }
                          onClick={() =>
                            setSelectedTool({ kind: "piece", color: "b", type })
                          }
                          className={`flex h-9 w-9 items-center justify-center rounded-md border ${
                            active
                              ? "border-ssci-rose bg-ssci-rose-soft shadow-[inset_0_0_0_1px_var(--illust-c04954)]"
                              : "border-ssci-border bg-ssci-canvas hover:bg-ssci-warn-border"
                          }`}
                          title={`Taruh Bidak Hitam (${type})`}
                          aria-label={`Taruh Bidak Hitam ${type}`}
                        >
                          <PieceSvg type={type} color="b" />
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        syncFromFen(
                          "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
                          []
                        )
                      }
                      className="rounded-md border border-ssci-border-strong bg-white px-2.5 py-1 text-xs font-semibold text-ssci-ink hover:bg-ssci-subtle-bg"
                    >
                      Posisi Awal
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMatrix({});
                        setCastlingRights("-");
                        setEnPassantSq("-");
                        setRecordedMoves([]);
                        setTacticalResult(null);
                        setFenInput("8/8/8/8/8/8/8/8 w - - 0 1");
                        setRecordBoardFen("8/8/8/8/8/8/8/8 w - - 0 1");
                      }}
                      className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-800 hover:bg-rose-100"
                    >
                      <Trash2 className="h-3 w-3" />
                      Kosongkan
                    </button>
                  </div>
                </div>
              </div>

              {/* Calibrated FIDE Free-Placement Board (a1 dark, h1 light) */}
              <div
                onDragOver={(e) => e.preventDefault()}
                className="relative aspect-square w-full max-w-[460px] rounded-xl border-2 border-[var(--illust-2b2420)] bg-[var(--illust-2b2420)] p-1 shadow-sm"
              >
                <div className="grid h-full w-full grid-cols-8 grid-rows-8 overflow-hidden rounded-lg">
                  {displayRanks.map((rank, rIdx) =>
                    displayFiles.map((file, fIdx) => {
                      const sq = `${file}${rank}`;
                      const isLight =
                        (FILES.indexOf(file) + (Number(rank) - 1)) % 2 === 1;
                      const piece = matrix[sq];

                      return (
                        <button
                          key={sq}
                          type="button"
                          onClick={() => handleSetupSquareClick(sq)}
                          onDragOver={(e) => e.preventDefault()}
                          onDrop={(e) => handleSetupDrop(sq, e)}
                          className={`relative box-border flex items-center justify-center overflow-hidden p-0 focus-visible:z-20 focus-visible:outline-2 focus-visible:outline-ssci-rose ${
                            isLight ? "bg-ssci-warn-border" : "bg-[var(--illust-9c7252)]"
                          }`}
                          aria-label={`Kotak Editor ${sq}`}
                        >
                          {fIdx === 0 && (
                            <span
                              className={`pointer-events-none absolute left-1 top-0.5 font-mono text-[10px] font-bold leading-none ${
                                isLight ? "text-[var(--illust-6e4e37)]" : "text-[var(--illust-f8efe3)]"
                              }`}
                            >
                              {rank}
                            </span>
                          )}
                          {rIdx === 7 && (
                            <span
                              className={`pointer-events-none absolute bottom-0.5 right-1 font-mono text-[10px] font-bold leading-none ${
                                isLight ? "text-[var(--illust-6e4e37)]" : "text-[var(--illust-f8efe3)]"
                              }`}
                            >
                              {file}
                            </span>
                          )}
                          {piece && (
                            <div
                              draggable
                              onDragStart={() => setDragPieceFromSq(sq)}
                              onDragEnd={(e) => {
                                if (
                                  e.dataTransfer.dropEffect === "none" &&
                                  dragPieceFromSq
                                ) {
                                  const next = { ...matrix };
                                  delete next[dragPieceFromSq];
                                  applyMatrixMutation(next);
                                }
                                setDragPieceFromSq(null);
                              }}
                              className="relative z-10 flex h-full w-full cursor-grab items-center justify-center active:cursor-grabbing"
                            >
                              <PieceSvg type={piece.type} color={piece.color} />
                            </div>
                          )}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Side to Move + Explicit Castling Rights */}
              <div className="space-y-2 rounded-lg border border-ssci-border bg-white px-3.5 py-2.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-ssci-ink">
                    Giliran Jalan Pertama:
                  </span>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setTurn("w");
                        setOrientation("white");
                        setRecordedMoves([]);
                        const nf = matrixToFen(
                          matrix,
                          "w",
                          castlingRights,
                          enPassantSq
                        );
                        setFenInput(nf);
                        setRecordBoardFen(nf);
                      }}
                      className={`rounded px-3 py-1 font-semibold ${
                        turn === "w"
                          ? "bg-ssci-ink text-white"
                          : "border border-ssci-border-strong bg-white text-ssci-muted"
                      }`}
                    >
                      Putih Jalan
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setTurn("b");
                        setOrientation("black");
                        setRecordedMoves([]);
                        const nf = matrixToFen(
                          matrix,
                          "b",
                          castlingRights,
                          enPassantSq
                        );
                        setFenInput(nf);
                        setRecordBoardFen(nf);
                      }}
                      className={`rounded px-3 py-1 font-semibold ${
                        turn === "b"
                          ? "bg-ssci-ink text-white"
                          : "border border-ssci-border-strong bg-white text-ssci-muted"
                      }`}
                    >
                      Hitam Jalan
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-ssci-border pt-2">
                  <span className="font-semibold text-ssci-muted">
                    Hak Rokade &amp; En Passant:
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(["K", "Q", "k", "q"] as const).map((flag) => {
                      const active = castlingRights.includes(flag);
                      return (
                        <button
                          key={flag}
                          type="button"
                          onClick={() => toggleCastlingFlag(flag)}
                          className={`rounded border px-2 py-0.5 font-mono text-xs font-bold ${
                            active
                              ? "border-ssci-rose bg-ssci-rose-soft text-ssci-rose-ink"
                              : "border-ssci-border-strong bg-ssci-canvas text-ssci-subtle"
                          }`}
                        >
                          {flag}
                        </button>
                      );
                    })}
                    <input
                      id="builder-en-passant"
                      aria-label="Kotak En Passant (misal e6 atau -)"
                      type="text"
                      value={enPassantSq}
                      maxLength={2}
                      onChange={(e) => {
                        const v = e.target.value.trim().toLowerCase() || "-";
                        setEnPassantSq(v);
                        const nf = matrixToFen(
                          matrix,
                          turn,
                          castlingRights,
                          v
                        );
                        setFenInput(nf);
                        setRecordBoardFen(nf);
                      }}
                      className="w-12 rounded border border-ssci-border-strong bg-ssci-canvas px-1.5 py-0.5 text-center font-mono text-xs text-ssci-ink"
                      title="En passant (misal e6 atau -)"
                    />
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <ChessBoard
                fen={recordBoardFen}
                orientation={orientation}
                boardTheme={boardTheme}
                interactive={true}
                onMove={handleRecordMove}
                sizeClass="w-full max-w-[460px]"
              />
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-ssci-border bg-white p-3 text-xs">
                <div>
                  <span className="font-semibold text-ssci-ink">
                    Solusi Terekam ({fideResult.sanMoves.length}):
                  </span>
                  <p className="mt-0.5 font-mono font-bold text-ssci-success">
                    {fideResult.sanMoves.length > 0
                      ? fideResult.sanMoves.join(" → ")
                      : "Mainkan langkah solusi di papan..."}
                  </p>
                </div>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={handleUndoRecordedMove}
                    disabled={recordedMoves.length === 0}
                    className="inline-flex items-center gap-1 rounded border border-ssci-border-strong bg-white px-2.5 py-1 text-xs font-semibold text-ssci-ink disabled:opacity-40"
                  >
                    <Undo2 className="h-3.5 w-3.5" />
                    Undo
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setRecordedMoves([]);
                      setRecordBoardFen(currentStartFen);
                      setTacticalResult(null);
                    }}
                    className="inline-flex items-center gap-1 rounded border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-800"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Reset
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* 2-Layer Verification Panel */}
          <div className="space-y-3 rounded-xl border border-ssci-border bg-white p-4">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-ssci-ink">
                <ShieldCheck className="h-4 w-4 text-ssci-rose" />
                Verifikasi 2 Lapis (Anti-Puzzle Salah)
              </span>
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                  fideResult.valid
                    ? "bg-emerald-50 text-emerald-700"
                    : "bg-rose-50 text-rose-800"
                }`}
              >
                {fideResult.valid ? "Lapis 1 Lulus" : "Lapis 1 Gagal"}
              </span>
            </div>

            <ul className="space-y-1.5 text-xs">
              {fideResult.checks.map((chk) => (
                <li key={chk.id} className="flex items-start gap-2">
                  {chk.passed ? (
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                  ) : (
                    <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600" />
                  )}
                  <div>
                    <span
                      className={
                        chk.passed
                          ? "font-medium text-ssci-ink"
                          : "font-semibold text-rose-800"
                      }
                    >
                      {chk.label}
                    </span>
                    {chk.detail && (
                      <p className="text-xs text-ssci-subtle">{chk.detail}</p>
                    )}
                  </div>
                </li>
              ))}
            </ul>

            <div className="border-t border-ssci-border pt-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-ssci-ink">
                  Lapis 2 — Cek Taktis Stockfish WASM:
                </span>
                <button
                  type="button"
                  disabled={!fideResult.valid || checkingEngine}
                  onClick={runStockfishCheck}
                  className="inline-flex items-center gap-1.5 rounded-md bg-ssci-ink px-3 py-1.5 text-xs font-semibold text-white hover:bg-[var(--illust-2b3344)] disabled:opacity-40"
                >
                  <Cpu className="h-3.5 w-3.5 text-amber-300" />
                  {checkingEngine
                    ? "Menganalisis..."
                    : "Cek Stockfish (Depth 12)"}
                </button>
              </div>
              {tacticalResult && (
                <p
                  className={`mt-2 rounded-md border px-3 py-2 text-xs font-semibold ${
                    tacticalResult.status === "pass"
                      ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                      : tacticalResult.status === "warning"
                      ? "border-amber-200 bg-amber-50 text-amber-900"
                      : "border-rose-200 bg-rose-50 text-rose-800"
                  }`}
                >
                  {tacticalResult.message}
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Right: Metadata, FEN/PGN & Publish Form */}
        <form
          onSubmit={handlePublish}
          className="space-y-4 rounded-xl border border-ssci-border bg-white p-5"
        >
          <div>
            <h3 className="font-display text-lg font-extrabold text-ssci-ink">
              {editingPuzzle
                ? "Edit Metadata & Solusi Puzzle"
                : "Metadata & Konten Edukasi Puzzle"}
            </h3>
            <p className="text-xs text-ssci-subtle">
              Sumber aktif: <strong>{sourceTag}</strong>
              {sourceId ? ` (${sourceId})` : ""}
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="builder-title"
                className="mb-1 block text-xs font-semibold text-ssci-ink"
              >
                Judul Puzzle
              </label>
              <input
                id="builder-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
                className="w-full rounded-md border border-ssci-border-strong bg-ssci-canvas px-3 py-2 text-xs font-medium text-ssci-ink"
              />
            </div>
            <div>
              <label
                htmlFor="builder-theme"
                className="mb-1 block text-xs font-semibold text-ssci-ink"
              >
                Kategori / Tema Taktik
              </label>
              <select
                id="builder-theme"
                value={theme}
                onChange={(e) => setTheme(e.target.value as PuzzleTheme)}
                className="w-full rounded-md border border-ssci-border-strong bg-ssci-canvas px-3 py-2 text-xs font-medium text-ssci-ink"
              >
                {(Object.keys(PUZZLE_THEME_LABELS) as PuzzleTheme[]).map(
                  (t) => (
                    <option key={t} value={t}>
                      {PUZZLE_THEME_LABELS[t].id} ({PUZZLE_THEME_LABELS[t].en})
                    </option>
                  )
                )}
              </select>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label
                htmlFor="builder-difficulty"
                className="mb-1 block text-xs font-semibold text-ssci-ink"
              >
                Tingkat Kesulitan
              </label>
              <select
                id="builder-difficulty"
                value={difficulty}
                onChange={(e) =>
                  setDifficulty(
                    e.target.value as "Pemula" | "Dasar" | "Menengah" | "Mahir"
                  )
                }
                className="w-full rounded-md border border-ssci-border-strong bg-ssci-canvas px-3 py-2 text-xs font-medium text-ssci-ink"
              >
                <option value="Pemula">Pemula</option>
                <option value="Dasar">Dasar</option>
                <option value="Menengah">Menengah</option>
                <option value="Mahir">Mahir</option>
              </select>
            </div>
            <div>
              <label
                htmlFor="builder-rating"
                className="mb-1 block text-xs font-semibold text-ssci-ink"
              >
                Estimasi Rating ELO
              </label>
              <input
                id="builder-rating"
                type="number"
                min={400}
                max={2500}
                value={rating}
                onChange={(e) => setRating(Number(e.target.value))}
                className="w-full rounded-md border border-ssci-border-strong bg-ssci-canvas px-3 py-2 text-xs font-medium text-ssci-ink tabular-nums"
              />
            </div>
            <div>
              <label
                htmlFor="builder-status"
                className="mb-1 block text-xs font-semibold text-ssci-ink"
              >
                Status Publikasi
              </label>
              <select
                id="builder-status"
                value={status}
                onChange={(e) =>
                  setStatus(
                    e.target.value as "published" | "draft" | "needs_review"
                  )
                }
                className="w-full rounded-md border border-ssci-border-strong bg-ssci-canvas px-3 py-2 text-xs font-medium text-ssci-ink"
              >
                <option value="published">Published (Tampil ke Siswa)</option>
                <option value="draft">Draft</option>
                <option value="needs_review">Needs Review</option>
              </select>
            </div>
          </div>

          {/* Paste Manual FEN */}
          <div>
            <label
              htmlFor="builder-fen"
              className="mb-1 block text-xs font-semibold text-ssci-ink"
            >
              FEN Posisi Awal (Auto-Sinkron dengan Papan, Rokade &amp; En Passant)
            </label>
            <input
              id="builder-fen"
              type="text"
              value={fenInput}
              onChange={(e) => {
                setFenInput(e.target.value);
                if (e.target.value.trim().split(/\s+/).length >= 4) {
                  try {
                    const c = new Chess(e.target.value.trim());
                    syncFromFen(c.fen(), []);
                  } catch {
                    // Wait until valid FEN typed
                  }
                }
              }}
              className="w-full rounded-md border border-ssci-border-strong bg-ssci-canvas px-3 py-2 font-mono text-xs text-ssci-ink"
            />
          </div>

          {/* Paste Manual PGN */}
          <div>
            <label
              htmlFor="builder-pgn"
              className="mb-1 block text-xs font-semibold text-ssci-ink"
            >
              Atau Tempel PGN Manual (Mendukung header [FEN])
            </label>
            <div className="flex gap-2">
              <input
                id="builder-pgn"
                type="text"
                value={pgnInput}
                onChange={(e) => setPgnInput(e.target.value)}
                placeholder="1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7#"
                className="flex-1 rounded-md border border-ssci-border-strong bg-ssci-canvas px-3 py-2 text-xs text-ssci-ink"
              />
              <button
                type="button"
                onClick={handleImportPgn}
                className="rounded-md border border-ssci-border-strong bg-[var(--illust-f7f4f0)] px-3 py-2 text-xs font-semibold text-ssci-ink hover:bg-[var(--illust-ebe5dd)]"
              >
                Muat PGN
              </button>
            </div>
          </div>

          <div>
            <label
              htmlFor="builder-hint"
              className="mb-1 block text-xs font-semibold text-ssci-ink"
            >
              Teks Hint Tahap 1 (Opsional — otomatis dibuat jika kosong)
            </label>
            <input
              id="builder-hint"
              type="text"
              value={hintText}
              onChange={(e) => setHintText(e.target.value)}
              placeholder="Misal: Perhatikan Pion di d4 yang bisa menggarpu dua perwira!"
              className="w-full rounded-md border border-ssci-border-strong bg-ssci-canvas px-3 py-2 text-xs text-ssci-ink"
            />
          </div>

          <div>
            <label
              htmlFor="builder-explanation"
              className="mb-1 block text-xs font-semibold text-ssci-ink"
            >
              Penjelasan Singkat Solusi (Ditampilkan Setelah Siswa Selesai)
            </label>
            <textarea
              id="builder-explanation"
              rows={2}
              value={explanationText}
              onChange={(e) => setExplanationText(e.target.value)}
              className="w-full rounded-md border border-ssci-border-strong bg-ssci-canvas px-3 py-2 text-xs text-ssci-ink"
            />
          </div>

          <Button
            type="submit"
            disabled={!fideResult.valid || checkingEngine}
            className="w-full"
          >
            {!fideResult.valid
              ? "Terkunci — Loloskan Validasi FIDE (Lapis 1) Dulu"
              : checkingEngine
              ? "Memverifikasi dengan Stockfish..."
              : editingPuzzle
              ? "Verifikasi & Simpan Perubahan Puzzle"
              : status === "published"
              ? "Verifikasi & Publish Puzzle ke Siswa"
              : "Simpan sebagai Draft / Needs Review"}
          </Button>
        </form>
      </div>
    </div>
  );
}
