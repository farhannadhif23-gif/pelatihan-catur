import { NextRequest, NextResponse } from "next/server";
import { apiErrorResponse } from "@/lib/server/errors";
import { getServerSession, isSameOriginRequest } from "@/lib/auth";
import { reviewSrsCard } from "@/lib/db/repository";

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
    const body = (await req.json()) as {
      cardId?: string;
      studentId?: string;
      solvedCleanly?: boolean;
      usedHint?: boolean;
      expectedLastReviewedAt?: string | null;
    };

    if (!body.cardId) {
      return NextResponse.json(
        { error: "ID kartu SRS wajib diisi." },
        { status: 400 }
      );
    }

    const isStaff = session.role === "admin";
    const studentId = isStaff
      ? body.studentId || session.studentId || session.id
      : session.studentId || session.id;

    const card = await reviewSrsCard(
      body.cardId,
      studentId,
      Boolean(body.solvedCleanly),
      Boolean(body.usedHint),
      typeof body.expectedLastReviewedAt === "string" || body.expectedLastReviewedAt === null
        ? body.expectedLastReviewedAt
        : undefined
    );

    if (!card) {
      return NextResponse.json(
        { error: "Kartu SRS tidak ditemukan." },
        { status: 404 }
      );
    }

    return NextResponse.json({ card });
  } catch (error) {
    return apiErrorResponse(error, "/api/srs/review", "Gagal memproses hasil latihan ulang SRS.");
  }
}
