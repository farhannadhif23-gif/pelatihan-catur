import { NextRequest, NextResponse } from "next/server";
import { apiErrorResponse } from "@/lib/server/errors";
import { getServerSession, isSameOriginRequest } from "@/lib/auth";
import {
  listSrsCards,
  upsertSrsCard,
  type UpsertSrsCardInput,
} from "@/lib/db/repository";
import { PUZZLE_THEME_LABELS, type PuzzleTheme } from "@/types/ssci";

const FEN_RE =
  /^[rnbqkpRNBQKP1-8/]{15,90}\s+[wb]\s+[KQkq-]{1,4}\s+(?:-|[a-h][36])(?:\s+\d+\s+\d+)?$/;
const UCI_RE = /^[a-h][1-8][a-h][1-8][qrbn]?$/;
const ALLOWED_SRS_THEMES = new Set<string>([
  "blunder",
  ...Object.keys(PUZZLE_THEME_LABELS),
]);

export async function GET(req: NextRequest) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const isStaff = session.role === "admin";
  const requestedStudentId = req.nextUrl.searchParams.get("studentId") ?? undefined;
  if (!isStaff && requestedStudentId && requestedStudentId !== (session.studentId ?? session.id)) {
    return NextResponse.json({ error: "Akses ditolak." }, { status: 403 });
  }
  const studentId = isStaff
    ? requestedStudentId || session.studentId || session.id
    : session.studentId || session.id;

  const cards = await listSrsCards(studentId);
  const nowMs = Date.now();
  const dueCards = cards.filter(
    (c) => c.status === "learning" && new Date(c.nextReviewAt).getTime() <= nowMs
  );
  const upcomingCards = cards.filter(
    (c) => c.status === "learning" && new Date(c.nextReviewAt).getTime() > nowMs
  );
  const masteredCards = cards.filter((c) => c.status === "mastered");

  return NextResponse.json({
    dueCards,
    upcomingCards,
    masteredCards,
    allCards: cards,
    stats: {
      due: dueCards.length,
      upcoming: upcomingCards.length,
      mastered: masteredCards.length,
      total: cards.length,
    },
  });
}

export async function POST(req: NextRequest) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json(
      { error: "Permintaan lintas situs (CSRF) ditolak." },
      { status: 403 }
    );
  }
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await req.json()) as Partial<UpsertSrsCardInput>;
    const rawFen = typeof body.fen === "string" ? body.fen.trim() : "";
    if (!rawFen || rawFen.length > 120 || !FEN_RE.test(rawFen)) {
      return NextResponse.json(
        { error: "Format posisi FEN tidak valid." },
        { status: 400 }
      );
    }

    if (
      !Array.isArray(body.solutionMoves) ||
      body.solutionMoves.length === 0 ||
      body.solutionMoves.length > 20
    ) {
      return NextResponse.json(
        { error: "Langkah solusi (1–20 langkah UCI) wajib valid." },
        { status: 400 }
      );
    }

    const cleanMoves: string[] = [];
    for (const mv of body.solutionMoves) {
      if (typeof mv !== "string" || !UCI_RE.test(mv.trim())) {
        return NextResponse.json(
          { error: "Salah satu langkah solusi UCI tidak valid." },
          { status: 400 }
        );
      }
      cleanMoves.push(mv.trim());
    }

    const orientation =
      body.orientation === undefined
        ? "white"
        : body.orientation === "white" || body.orientation === "black"
        ? body.orientation
        : null;
    if (!orientation) {
      return NextResponse.json(
        { error: "Orientasi papan harus 'white' atau 'black'." },
        { status: 400 }
      );
    }

    const sourceType =
      body.sourceType === undefined
        ? "curriculum_puzzle"
        : body.sourceType === "curriculum_puzzle" ||
          body.sourceType === "game_blunder"
        ? body.sourceType
        : null;
    if (!sourceType) {
      return NextResponse.json(
        { error: "Jenis sumber kartu SRS tidak valid." },
        { status: 400 }
      );
    }

    const theme: PuzzleTheme | "blunder" =
      typeof body.theme === "string" && ALLOWED_SRS_THEMES.has(body.theme)
        ? (body.theme as PuzzleTheme | "blunder")
        : "fork";

    const isStaff = session.role === "admin";
    const studentId = isStaff
      ? body.studentId?.trim() || session.studentId || session.id
      : session.studentId || session.id;

    const existingCards = await listSrsCards(studentId);
    const normFenKey = rawFen.split(/\s+/).slice(0, 4).join(" ");
    const alreadyExists = existingCards.some(
      (c) => c.fen.trim().split(/\s+/).slice(0, 4).join(" ") === normFenKey
    );
    if (!alreadyExists && existingCards.length >= 300) {
      return NextResponse.json(
        { error: "Batas maksimal 300 kartu SRS per siswa telah tercapai." },
        { status: 400 }
      );
    }

    const card = await upsertSrsCard({
      studentId,
      sourceType,
      sourceId:
        typeof body.sourceId === "string"
          ? body.sourceId.trim().slice(0, 80)
          : undefined,
      sourceLabel:
        String(body.sourceLabel ?? "Puzzle Taktik SSCI").trim().slice(0, 140) ||
        "Puzzle Taktik SSCI",
      theme,
      fen: rawFen,
      solutionMoves: cleanMoves,
      orientation,
      hint:
        String(body.hint ?? "Cari langkah taktik terbaik di posisi ini!")
          .trim()
          .slice(0, 300) || "Cari langkah taktik terbaik di posisi ini!",
      explanation:
        String(
          body.explanation ?? "Langkah ini memenangkan materi atau memaksa Skakmat."
        )
          .trim()
          .slice(0, 500) ||
        "Langkah ini memenangkan materi atau memaksa Skakmat.",
      dueImmediately: body.dueImmediately ?? true,
    });

    return NextResponse.json({ card }, { status: 201 });
  } catch (error) {
    if ((error as { code?: unknown }).code === "SRS_CARD_LIMIT_REACHED") {
      return NextResponse.json(
        { error: "Batas maksimal 300 kartu SRS per siswa telah tercapai." },
        { status: 400 }
      );
    }
    return apiErrorResponse(error, "/api/srs/due", "Gagal menambahkan kartu ke Bank Latihan Ulang.");
  }
}
