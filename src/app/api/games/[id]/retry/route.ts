import { NextRequest, NextResponse } from "next/server";
import { apiErrorResponse } from "@/lib/server/errors";
import { getServerSession, isSameOriginRequest } from "@/lib/auth";
import { markGameRetrySolved } from "@/lib/db/repository";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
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

  const { id } = await context.params;
  try {
    const body = (await req.json()) as { ply?: number; studentId?: string };
    if (
      typeof body.ply !== "number" ||
      !Number.isInteger(body.ply) ||
      body.ply < 0 ||
      body.ply > 1000
    ) {
      return NextResponse.json(
        { error: "Nomor langkah (ply) tidak valid." },
        { status: 400 }
      );
    }

    const isStaff = session.role === "admin";
    const studentId = isStaff
      ? body.studentId || session.studentId || session.id
      : session.studentId || session.id;

    const updated = await markGameRetrySolved(id, studentId, body.ply);
    if (!updated) {
      return NextResponse.json(
        { error: "Riwayat partai tidak ditemukan." },
        { status: 404 }
      );
    }

    return NextResponse.json({ game: updated });
  } catch (error) {
    return apiErrorResponse(error, "/api/games/[id]/retry", "Gagal memperbarui status Retry Blunder.");
  }
}
