import { NextRequest, NextResponse } from "next/server";
import { getServerSession, isSameOriginRequest } from "@/lib/auth";
import { clearAiCache, getAiCacheStats } from "@/lib/db/repository";

export async function GET() {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (session.role !== "admin") {
    return NextResponse.json(
      { error: "Hanya Admin Sekolah yang dapat melihat statistik AI Cache." },
      { status: 403 }
    );
  }

  const stats = await getAiCacheStats();
  return NextResponse.json(stats);
}

export async function DELETE(req: NextRequest) {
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
  if (session.role !== "admin") {
    return NextResponse.json(
      { error: "Hanya Admin Sekolah yang dapat membersihkan AI Cache." },
      { status: 403 }
    );
  }

  const deletedCount = await clearAiCache();
  return NextResponse.json({ ok: true, deletedCount });
}
