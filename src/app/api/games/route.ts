import { NextRequest, NextResponse } from "next/server";
import { apiErrorResponse } from "@/lib/server/errors";
import { getServerSession, isSameOriginRequest } from "@/lib/auth";
import {
  countStudentGamesOnWibDate,
  listGameSummaries,
  listGames,
  MAX_GAMES_PER_STUDENT_PER_DAY,
  saveAnalyzedGame,
} from "@/lib/db/repository";
import type {
  AnalyzedGameRecord,
  GameMoveClassification,
  GameReviewPly,
} from "@/types/ssci";

const ALLOWED_GAME_SOURCES = new Set(["bot", "pgn_import"]);
const ALLOWED_COLORS = new Set(["white", "black"]);
const ALLOWED_RESULTS = new Set(["win", "loss", "draw"]);
const ALLOWED_CLASSIFICATIONS = new Set<GameMoveClassification>([
  "brilliant",
  "best",
  "good",
  "inaccuracy",
  "mistake",
  "blunder",
]);

function clampInt(raw: unknown, min: number, max: number, fallback = 0): number {
  const n = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function sanitizePlies(raw: unknown): GameReviewPly[] | null {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > 400) {
    return null;
  }
  const out: GameReviewPly[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") return null;
    const ply = item as Partial<GameReviewPly>;
    const classification =
      ply.classification && ALLOWED_CLASSIFICATIONS.has(ply.classification)
        ? ply.classification
        : "good";
    out.push({
      ply: clampInt(ply.ply, 0, 1000, out.length + 1),
      moveNumber: clampInt(ply.moveNumber, 1, 500, 1),
      color: ply.color === "b" ? "b" : "w",
      fenBefore: String(ply.fenBefore ?? "").trim().slice(0, 120),
      fenAfter: String(ply.fenAfter ?? "").trim().slice(0, 120),
      movePlayedUci: String(ply.movePlayedUci ?? "").trim().slice(0, 8),
      movePlayedSan: String(ply.movePlayedSan ?? "").trim().slice(0, 16),
      bestMoveUci: String(ply.bestMoveUci ?? "").trim().slice(0, 8),
      bestMoveSan: String(ply.bestMoveSan ?? "").trim().slice(0, 16),
      evalBeforeCp: clampInt(ply.evalBeforeCp, -20000, 20000, 0),
      evalAfterCp: clampInt(ply.evalAfterCp, -20000, 20000, 0),
      cpl: clampInt(ply.cpl, 0, 20000, 0),
      classification,
      retrySolved: Boolean(ply.retrySolved),
      ...(typeof ply.aiNote === "string"
        ? { aiNote: ply.aiNote.trim().slice(0, 400) }
        : {}),
    });
  }
  return out;
}

export async function GET(req: NextRequest) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const requestedStudentId = req.nextUrl.searchParams.get("studentId") ?? undefined;
  const isStaff = session.role === "admin";
  if (!isStaff && requestedStudentId && requestedStudentId !== (session.studentId ?? session.id)) {
    return NextResponse.json({ error: "Akses ditolak." }, { status: 403 });
  }
  const effectiveStudentId = isStaff
    ? requestedStudentId
    : session.studentId ?? session.id;

  const wantsSummary = req.nextUrl.searchParams.get("view") === "summary";
  if (wantsSummary) {
    const games = await listGameSummaries(effectiveStudentId);
    return NextResponse.json({ games });
  }

  const games = await listGames(effectiveStudentId);
  return NextResponse.json({ games });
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
    const body = (await req.json()) as Partial<
      Omit<AnalyzedGameRecord, "id" | "createdAt">
    >;

    const isStaff = session.role === "admin";
    const studentId = isStaff
      ? body.studentId?.trim() || session.studentId || session.id
      : session.studentId || session.id;

    if ((await countStudentGamesOnWibDate(studentId)) >= MAX_GAMES_PER_STUDENT_PER_DAY) {
      return NextResponse.json(
        { error: "Batas 20 partai per hari sudah tercapai." },
        { status: 429 }
      );
    }

    if (typeof body.pgn !== "string" || !body.pgn.trim() || body.pgn.length > 30_000) {
      return NextResponse.json(
        { error: "Data PGN tidak valid atau melebihi batas ukuran (30 KB)." },
        { status: 400 }
      );
    }

    const sanitizedPlies = sanitizePlies(body.plies);
    if (!sanitizedPlies) {
      return NextResponse.json(
        { error: "Data analisis langkah partai (1–400 langkah) tidak valid." },
        { status: 400 }
      );
    }

    const source =
      body.source && ALLOWED_GAME_SOURCES.has(body.source)
        ? body.source
        : "pgn_import";
    const playerColor =
      body.playerColor && ALLOWED_COLORS.has(body.playerColor)
        ? body.playerColor
        : "white";
    const result =
      body.result && ALLOWED_RESULTS.has(body.result) ? body.result : "draw";

    const requestedKey = req.headers.get("Idempotency-Key");
    const requestId = requestedKey && /^[a-z0-9-]{16,80}$/i.test(requestedKey) ? requestedKey : undefined;
    const resultRecord = await saveAnalyzedGame({
      studentId,
      source,
      opponentName: String(body.opponentName ?? "Lawan SSCI").trim().slice(0, 80) || "Lawan SSCI",
      botLevel:
        typeof body.botLevel === "number" && Number.isFinite(body.botLevel)
          ? clampInt(body.botLevel, 1, 3500, 1)
          : undefined,
      playerColor,
      result,
      pgn: body.pgn.trim().slice(0, 30_000),
      accuracyWhite: clampInt(body.accuracyWhite, 0, 100, 0),
      accuracyBlack: clampInt(body.accuracyBlack, 0, 100, 0),
      playerAccuracy: clampInt(body.playerAccuracy, 0, 100, 0),
      blunderCount: clampInt(body.blunderCount, 0, 400, 0),
      mistakeCount: clampInt(body.mistakeCount, 0, 400, 0),
      inaccuracyCount: clampInt(body.inaccuracyCount, 0, 400, 0),
      brilliantCount: clampInt(body.brilliantCount, 0, 400, 0),
      bestCount: clampInt(body.bestCount, 0, 400, 0),
      plies: sanitizedPlies,
    }, requestId);

    return NextResponse.json(resultRecord, { status: 201 });
  } catch (error) {
    return apiErrorResponse(error, "/api/games", "Gagal menyimpan hasil analisis partai.");
  }
}
