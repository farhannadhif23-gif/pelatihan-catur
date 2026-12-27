import { NextRequest, NextResponse } from "next/server";
import { Chess } from "chess.js";
import { logWarn } from "@/lib/server/errors";
import { getServerSession } from "@/lib/auth";
import { validatePuzzleFide } from "@/lib/puzzle-validator";
import { isValidLichessPuzzleId } from "@/lib/security";
import type { PuzzleTheme, TacticalPuzzle } from "@/types/ssci";

const FETCH_TIMEOUT_MS = 8000;

// Built-in curated offline-safe verified puzzle catalog for fast browsing by theme & ELO
const RAW_CURATED_CATALOG: Omit<TacticalPuzzle, "id">[] = [
  {
    title: "Koridor Skakmat Benteng Baris Belakang",
    source: "ssci_custom",
    sourceId: "ssci-bank:mat1-corridor",
    theme: "mateIn1",
    difficulty: "Pemula",
    rating: 680,
    fen: "6k1/5ppp/4p3/8/8/1B6/5PPP/3R2K1 w - - 0 1",
    moves: ["d1d8"],
    orientation: "white",
    hint: "Baris ke-8 kosong dan pion Hitam mengurung Rajanya sendiri!",
    explanation: "1.Rd8# adalah Skakmat Baris Belakang bersih.",
    status: "published",
    isEngineVerified: true,
  },
  {
    title: "Skakmat Ciuman Maut (Menteri & Pion)",
    source: "ssci_custom",
    sourceId: "ssci-bank:mat1-kiss",
    theme: "mateIn1",
    difficulty: "Pemula",
    rating: 610,
    fen: "6k1/5p2/5P1Q/8/8/8/8/6K1 w - - 0 1",
    moves: ["h6g7"],
    orientation: "white",
    hint: "Pion f6 menjaga kotak g7 dengan sangat kuat!",
    explanation: "1.Qg7# adalah Skakmat karena Pion f6 melindungi Menteri g7.",
    status: "published",
    isEngineVerified: true,
  },
  {
    title: "Skakmat 2 Langkah Duet Benteng Lajur-d",
    source: "ssci_custom",
    sourceId: "ssci-bank:mat2-double-rook-d",
    theme: "mateIn2",
    difficulty: "Menengah",
    rating: 1120,
    fen: "r2r2k1/5ppp/8/8/8/8/3R1PPP/3R2K1 w - - 0 1",
    moves: ["d2d8", "a8d8", "d1d8"],
    orientation: "white",
    hint: "Dua Benteng Putih menumpuk di lajur-d — dobrak baris ke-8!",
    explanation: "1.Rxd8+! Rxd8 2.Rxd8# menuntaskan Skakmat Baris Belakang paksa.",
    status: "published",
    isEngineVerified: true,
  },
  {
    title: "Garpu Pion Tengah (Benteng & Kuda)",
    source: "ssci_custom",
    sourceId: "ssci-bank:fork-pawn-rn",
    theme: "fork",
    difficulty: "Dasar",
    rating: 860,
    fen: "6k1/5ppp/2r1n3/8/3PP3/8/5PPP/4R1K1 w - - 0 1",
    moves: ["d4d5", "c6d6", "d5e6"],
    orientation: "white",
    hint: "Dorong pion d4 satu kotak (dijaga pion e4!) untuk menyerang Benteng c6 dan Kuda e6 sekaligus!",
    explanation: "1.d5! tidak bisa dimakan oleh Benteng maupun Kuda — Putih menang perwira penuh!",
    status: "published",
    isEngineVerified: true,
  },
  {
    title: "Paku Benteng ke Menteri (Lajur-e)",
    source: "ssci_custom",
    sourceId: "ssci-bank:pin-rook-queen-e",
    theme: "pin",
    difficulty: "Dasar",
    rating: 960,
    fen: "4k3/pp3ppp/4q3/8/8/2B5/PP1Q1PPP/2R3K1 w - - 0 1",
    moves: ["c1e1", "e6e1", "d2e1"],
    orientation: "white",
    hint: "Raja dan Menteri Hitam sejajar di lajur-e — paku dengan Benteng c1!",
    explanation: "1.Re1! memaku Menteri Hitam e6 tepat di depan Raja e8 (dijaga Menteri d2).",
    status: "published",
    isEngineVerified: true,
  },
  {
    title: "Tusuk Sate Diagonal Gajah ke Sudut h8",
    source: "ssci_custom",
    sourceId: "ssci-bank:skewer-diag-h8",
    theme: "skewer",
    difficulty: "Menengah",
    rating: 1040,
    fen: "7r/2p2p1p/8/4k3/8/8/2PB1PPP/6K1 w - - 0 1",
    moves: ["d2c3", "e5e4", "c3h8"],
    orientation: "white",
    hint: "Raja e5 dan Benteng h8 sejajar di diagonal gelap — Skak dengan Gajah di c3!",
    explanation: "1.Bc3+! menembus Raja e5 dan langsung menyambar Benteng h8 gratis.",
    status: "published",
    isEngineVerified: true,
  },
  {
    title: "Promosi Pion Sambil Skakmat Baris Belakang",
    source: "ssci_custom",
    sourceId: "ssci-bank:promo-mate-1",
    theme: "promotion",
    difficulty: "Pemula",
    rating: 740,
    fen: "6k1/1P3ppp/8/8/8/8/5PPP/6K1 w - - 0 1",
    moves: ["b7b8q"],
    orientation: "white",
    hint: "Promosikan pion b7 ke baris ke-8 untuk langsung Skakmat!",
    explanation: "1.b8=Q# mempromosikan pion sekaligus langsung Skakmat Baris Belakang!",
    status: "published",
    isEngineVerified: true,
  },
  {
    title: "Skak Terbuka Menang Menteri",
    source: "ssci_custom",
    sourceId: "ssci-bank:disc-rook-q",
    theme: "discoveredAttack",
    difficulty: "Menengah",
    rating: 1150,
    fen: "4k3/ppp2ppp/8/3q4/4B3/8/PPP2PPP/4R1K1 w - - 0 1",
    moves: ["e4d5"],
    orientation: "white",
    hint: "Gajah e4 bisa langsung memakan Menteri d5 sambil membuka Skak dari Benteng e1!",
    explanation: "1.Bxd5+! merebut Menteri secara gratis karena Benteng e1 membuka Skak ke Raja e8!",
    status: "published",
    isEngineVerified: true,
  },
  {
    title: "Tangkap Benteng Gantung di e5",
    source: "ssci_custom",
    sourceId: "ssci-bank:hang-rook-e5",
    theme: "hangingPiece",
    difficulty: "Pemula",
    rating: 650,
    fen: "6k1/ppp2ppp/8/4r3/8/2B5/PPP2PPP/6K1 w - - 0 1",
    moves: ["c3e5"],
    orientation: "white",
    hint: "Benteng Hitam di e5 tidak dijaga satu pun buahnya!",
    explanation: "1.Bxe5 langsung menangkap Benteng gratis (+5 poin)!",
    status: "published",
    isEngineVerified: true,
  },
];

const CURATED_CATALOG: Omit<TacticalPuzzle, "id">[] = RAW_CURATED_CATALOG.filter(
  (p) => validatePuzzleFide(p.fen, p.moves).valid
);

function mapLichessTheme(themes: string[] = []): PuzzleTheme {
  const lower = themes.map((t) => t.toLowerCase());
  if (lower.includes("matein1")) return "mateIn1";
  if (lower.includes("matein2")) return "mateIn2";
  if (lower.includes("fork")) return "fork";
  if (lower.includes("pin")) return "pin";
  if (lower.includes("skewer")) return "skewer";
  if (lower.includes("discoveredattack")) return "discoveredAttack";
  if (lower.includes("promotion") || lower.includes("advancedpawn")) return "promotion";
  if (lower.includes("hangingpiece")) return "hangingPiece";
  return "fork";
}

function inferChessComTheme(fen: string, uciMoves: string[]): PuzzleTheme {
  try {
    const c = new Chess(fen);
    for (const u of uciMoves) {
      c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] as "q" | "r" | "b" | "n" | undefined });
    }
    if (c.isCheckmate()) {
      if (uciMoves.length === 1) return "mateIn1";
      if (uciMoves.length <= 3) return "mateIn2";
    }
    if (uciMoves.some((u) => u.length === 5)) return "promotion";
  } catch (error) {
    logWarn("PUZZLE_THEME_INFERENCE_FAILED", error);
  }
  return "fork";
}

function ratingToDifficulty(rating: number): "Pemula" | "Dasar" | "Menengah" | "Mahir" {
  if (rating < 800) return "Pemula";
  if (rating < 1150) return "Dasar";
  if (rating < 1550) return "Menengah";
  return "Mahir";
}

function extractFenHeaderFromPgn(pgn: string): string | null {
  const m = pgn.match(/\[FEN\s+"([^"]+)"\]/i);
  return m?.[1]?.trim() || null;
}

export async function GET(req: NextRequest) {
  const session = await getServerSession();
  if (!session || session.role !== "admin") {
    return NextResponse.json(
      { error: "Hanya Admin SSCI yang dapat mengimpor puzzle eksternal." },
      { status: 403 }
    );
  }

  const source = req.nextUrl.searchParams.get("source") ?? "lichess";
  const puzzleId = req.nextUrl.searchParams.get("id")?.trim();

  // Built-in curated catalog filtered by theme & rating (works offline + instant!)
  if (source === "catalog") {
    const themeFilter = req.nextUrl.searchParams.get("theme") ?? "all";
    const minRating = Number(req.nextUrl.searchParams.get("minRating") ?? 400);
    const maxRating = Number(req.nextUrl.searchParams.get("maxRating") ?? 2500);
    const items = CURATED_CATALOG.filter((p) => {
      if (themeFilter !== "all" && p.theme !== themeFilter) return false;
      return p.rating >= minRating && p.rating <= maxRating;
    });
    return NextResponse.json({ ok: true, puzzles: items });
  }

  try {
    if (source === "lichess") {
      if (puzzleId && !isValidLichessPuzzleId(puzzleId)) {
        return NextResponse.json(
          { error: "ID puzzle Lichess tidak valid (gunakan 4–12 karakter huruf/angka, misal: 00sHx)." },
          { status: 400 }
        );
      }

      const url = puzzleId
        ? `https://lichess.org/api/puzzle/${encodeURIComponent(puzzleId)}`
        : "https://lichess.org/api/puzzle/daily";

      const res = await fetch(url, {
        headers: { Accept: "application/json", "User-Agent": "SSCI-Learn/4.0" },
        cache: "no-store",
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });

      if (!res.ok) {
        return NextResponse.json(
          { error: `Lichess API gagal (${res.status}). Periksa ID puzzle atau koneksi internet.` },
          { status: 502 }
        );
      }

      const data = (await res.json()) as {
        game?: { pgn?: string };
        puzzle?: {
          id?: string;
          rating?: number;
          initialPly?: number;
          solution?: string[];
          themes?: string[];
        };
      };

      const pgn = data.game?.pgn;
      const pzl = data.puzzle;
      if (!pgn || !pzl?.solution?.length) {
        return NextResponse.json(
          { error: "Format respons Lichess tidak lengkap." },
          { status: 502 }
        );
      }

      const fullGame = new Chess();
      fullGame.loadPgn(pgn);
      const history = fullGame.history({ verbose: true });

      // Try initialPly + 1 first (standard Lichess API); fallback to initialPly if needed
      let startFen = "";
      let fideOk = false;
      for (const offset of [1, 0]) {
        const candidate = new Chess();
        const stopPly = Math.max(0, Math.min(history.length, (pzl.initialPly ?? 0) + offset));
        for (let i = 0; i < stopPly; i++) candidate.move(history[i]);
        const check = validatePuzzleFide(candidate.fen(), pzl.solution);
        if (check.valid) {
          startFen = candidate.fen();
          fideOk = true;
          break;
        }
      }

      if (!fideOk || !startFen) {
        return NextResponse.json(
          { error: "Puzzle Lichess gagal melewati validasi legalitas FIDE." },
          { status: 422 }
        );
      }

      const rating = pzl.rating ?? 1000;
      const theme = mapLichessTheme(pzl.themes);
      const side = startFen.split(" ")[1] === "b" ? "black" : "white";

      return NextResponse.json({
        ok: true,
        puzzle: {
          title: `Lichess Puzzle #${pzl.id ?? "Daily"}`,
          source: "lichess_cc0",
          sourceId: `lichess:${pzl.id ?? "daily"}`,
          theme,
          difficulty: ratingToDifficulty(rating),
          rating,
          fen: startFen,
          moves: pzl.solution,
          orientation: side,
          hint: `Cari taktik terbaik untuk ${side === "white" ? "Putih" : "Hitam"} (tema: ${(pzl.themes ?? []).slice(0, 2).join(", ") || theme}).`,
          explanation: `Puzzle terverifikasi FIDE dari Lichess (#${pzl.id ?? "Daily"}) dengan rating ${rating}.`,
        },
      });
    }

    if (source === "chesscom" || source === "chesscom_random") {
      const url =
        source === "chesscom_random"
          ? "https://api.chess.com/pub/puzzle/random"
          : "https://api.chess.com/pub/puzzle";

      const res = await fetch(url, {
        headers: { Accept: "application/json", "User-Agent": "SSCI-Learn/4.0" },
        cache: "no-store",
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });

      if (!res.ok) {
        return NextResponse.json(
          { error: `Chess.com API gagal (${res.status}).` },
          { status: 502 }
        );
      }

      const data = (await res.json()) as {
        title?: string;
        url?: string;
        fen?: string;
        pgn?: string;
      };

      if (!data.fen || !data.pgn) {
        return NextResponse.json(
          { error: "Data puzzle Chess.com tidak lengkap." },
          { status: 502 }
        );
      }

      const pgnChess = new Chess();
      pgnChess.loadPgn(data.pgn);
      const verboseMoves = pgnChess.history({ verbose: true });
      const uciMoves = verboseMoves.map(
        (m) => `${m.from}${m.to}${m.promotion ?? ""}`
      );

      // Verify starting FEN (prefer data.fen if moves are legal, else PGN [FEN] header)
      const headerFen = extractFenHeaderFromPgn(data.pgn);
      let verifiedFen: string | null = null;
      for (const cand of [data.fen, headerFen]) {
        if (!cand) continue;
        const v = validatePuzzleFide(cand, uciMoves);
        if (v.valid) {
          verifiedFen = new Chess(cand).fen();
          break;
        }
      }

      if (!verifiedFen) {
        return NextResponse.json(
          {
            error:
              "Puzzle Chess.com memiliki variasi PGN yang tidak cocok dengan FEN awal (gagal validasi FIDE). Coba ambil puzzle lain.",
          },
          { status: 422 }
        );
      }

      const side = verifiedFen.split(" ")[1] === "b" ? "black" : "white";
      const theme = inferChessComTheme(verifiedFen, uciMoves);
      const sourceId = `chesscom:${data.url?.split("/").pop() ?? Date.now()}`;
      const estimatedRating =
        theme === "mateIn1" ? 780 : theme === "mateIn2" ? 1120 : 1200;

      return NextResponse.json({
        ok: true,
        puzzle: {
          title: data.title || "Chess.com Puzzle",
          source: "chesscom",
          sourceId,
          theme,
          difficulty: ratingToDifficulty(estimatedRating),
          rating: estimatedRating,
          fen: verifiedFen,
          moves: uciMoves,
          orientation: side,
          hint: `Temukan langkah terkuat ${side === "white" ? "Putih" : "Hitam"} dari Chess.com Puzzle.`,
          explanation: `Diimpor & terverifikasi FIDE dari Chess.com (${data.title ?? "Daily Puzzle"}).`,
        },
      });
    }

    return NextResponse.json({ error: "Sumber import tidak dikenal." }, { status: 400 });
  } catch (err) {
    const isTimeout =
      err instanceof Error &&
      (err.name === "TimeoutError" || err.name === "AbortError");
    return NextResponse.json(
      {
        error: isTimeout
          ? "Permintaan ke server eksternal melebihi batas waktu (8 detik). Coba gunakan Katalog Kurasi SSCI."
          : "Gagal mengimpor puzzle eksternal. Periksa koneksi jaringan atau coba Katalog Kurasi SSCI.",
      },
      { status: isTimeout ? 504 : 500 }
    );
  }
}
