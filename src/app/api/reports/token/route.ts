import { NextRequest, NextResponse } from "next/server";
import { apiErrorResponse } from "@/lib/server/errors";
import { INITIAL_STUDENTS } from "@/data/student-roster";
import {
  getServerSession,
  isSameOriginRequest,
  signReportShareToken,
} from "@/lib/auth";
import { getWorkspacePayload } from "@/lib/db/repository";
import type { StudentRecord } from "@/types/ssci";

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
    const body = (await req.json()) as { studentId?: string };
    const isStaff = session.role === "admin";
    const targetStudentId = isStaff
      ? body.studentId?.trim() || session.studentId
      : session.studentId ?? session.id;

    if (!targetStudentId || targetStudentId.length > 64) {
      return NextResponse.json(
        { error: "ID siswa tidak valid." },
        { status: 400 }
      );
    }

    const ws = await getWorkspacePayload();
    const students =
      ws && Array.isArray(ws.students) && ws.students.length > 0
        ? (ws.students as StudentRecord[])
        : INITIAL_STUDENTS;
    const exists = students.some((s) => s.id === targetStudentId);
    if (!exists) {
      return NextResponse.json(
        { error: "Data siswa tidak ditemukan di database sekolah." },
        { status: 404 }
      );
    }

    const token = signReportShareToken(targetStudentId, 30);
    return NextResponse.json({
      ok: true,
      token,
      path: `/report/${token}`,
      expiresInDays: 30,
    });
  } catch (error) {
    return apiErrorResponse(error, "/api/reports/token", "Gagal membuat tautan rapor orang tua.");
  }
}
