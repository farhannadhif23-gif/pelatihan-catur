import { NextRequest, NextResponse } from "next/server";
import { apiErrorResponse } from "@/lib/server/errors";
import { getServerSession } from "@/lib/auth";
import { getGame } from "@/lib/db/repository";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { id } = await context.params;
    const requestedStudentId = req.nextUrl.searchParams.get("studentId") ?? undefined;
    const isStaff = session.role === "admin";
    if (!isStaff && requestedStudentId && requestedStudentId !== (session.studentId ?? session.id)) {
      return NextResponse.json({ error: "Akses ditolak." }, { status: 403 });
    }
    const studentId = isStaff
      ? requestedStudentId || session.studentId || session.id
      : session.studentId ?? session.id;
    const game = await getGame(id, studentId);
    if (!game) {
      return NextResponse.json({ error: "Riwayat partai tidak ditemukan." }, { status: 404 });
    }
    return NextResponse.json({ game });
  } catch (error) {
    return apiErrorResponse(error, "/api/games/[id]", "Gagal memuat riwayat partai.");
  }
}
