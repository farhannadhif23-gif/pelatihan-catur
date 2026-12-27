import { NextRequest, NextResponse } from "next/server";
import { apiErrorResponse } from "@/lib/server/errors";
import { getServerSession, isSameOriginRequest } from "@/lib/auth";
import {
  getStorageMode,
  mergeStaffWorkspaceUpdate,
  mergeStudentProgressInWorkspace,
} from "@/lib/db/repository";
import { consumeRateLimit } from "@/lib/rate-limit";
import { buildWorkspaceSnapshotForSession } from "@/lib/workspace-snapshot";
import type { StudentRecord } from "@/types/ssci";

export async function GET() {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const snapshot = await buildWorkspaceSnapshotForSession(session);
  return NextResponse.json(snapshot);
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
  if (!consumeRateLimit(`sync:${session.id}`, 30, 60_000)) {
    return NextResponse.json(
      { error: "Terlalu banyak sinkronisasi. Coba lagi dalam satu menit." },
      { status: 429 }
    );
  }

  try {
    const body = (await req.json()) as {
      scope?: "student_self" | "staff_workspace";
      studentSelf?: StudentRecord;
      workspace?: Record<string, unknown>;
    };

    if (session.role === "student") {
      // Strictly reject any attempt by a student to overwrite the shared school workspace!
      if (body.workspace) {
        return NextResponse.json(
          {
            error:
              "Akses ditolak. Siswa hanya diizinkan menyinkronkan progres miliknya sendiri.",
          },
          { status: 403 }
        );
      }

      if (!body.studentSelf || typeof body.studentSelf !== "object") {
        return NextResponse.json(
          { error: "Payload progres siswa (studentSelf) tidak valid." },
          { status: 400 }
        );
      }

      const selfId = session.studentId ?? session.id;
      if (body.studentSelf.id && body.studentSelf.id !== selfId) {
        return NextResponse.json(
          {
            error:
              "Akses ditolak. Tidak dapat mengubah progres siswa lain.",
          },
          { status: 403 }
        );
      }

      await mergeStudentProgressInWorkspace(selfId, body.studentSelf);
      return NextResponse.json({
        ok: true,
        scope: "student_self",
        storageMode: getStorageMode(),
        syncedAt: new Date().toISOString(),
      });
    }

    // Staff (coach or admin)
    if (body.scope === "student_self" && body.studentSelf?.id) {
      await mergeStudentProgressInWorkspace(
        body.studentSelf.id,
        body.studentSelf
      );
      return NextResponse.json({
        ok: true,
        scope: "student_self",
        storageMode: getStorageMode(),
        syncedAt: new Date().toISOString(),
      });
    }

    if (!body.workspace || typeof body.workspace !== "object") {
      return NextResponse.json(
        { error: "Payload workspace tidak valid." },
        { status: 400 }
      );
    }

    await mergeStaffWorkspaceUpdate("admin", body.workspace);

    return NextResponse.json({
      ok: true,
      scope: "staff_workspace",
      storageMode: getStorageMode(),
      syncedAt: new Date().toISOString(),
    });
  } catch (error) {
    return apiErrorResponse(error, "/api/state/sync", "Gagal menyimpan sinkronisasi workspace.");
  }
}
