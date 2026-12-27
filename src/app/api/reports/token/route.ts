import { NextRequest, NextResponse } from "next/server";
import { apiErrorResponse } from "@/lib/server/errors";
import { INITIAL_STUDENTS } from "@/data/student-roster";
import {
  getServerSession,
  isSameOriginRequest,
  signReportShareToken,
} from "@/lib/auth";
import {
  bumpReportTokenVersion,
  getReportTokenVersion,
  getWorkspacePayload,
} from "@/lib/db/repository";
import { resolveSchoolStudents } from "@/lib/school-roster";

async function resolveTargetStudent(
  req: NextRequest
): Promise<
  | { ok: true; studentId: string }
  | { ok: false; response: NextResponse }
> {
  const session = await getServerSession();
  if (!session) {
    return { ok: false, response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }

  const body = (await req.json()) as { studentId?: string; action?: "revoke" };
  const isStaff = session.role === "admin";
  const targetStudentId = isStaff
    ? body.studentId?.trim() || session.studentId
    : session.studentId ?? session.id;

  if (!targetStudentId || targetStudentId.length > 64) {
    return {
      ok: false,
      response: NextResponse.json({ error: "ID siswa tidak valid." }, { status: 400 }),
    };
  }

  const ws = await getWorkspacePayload();
  const roster = resolveSchoolStudents(ws, {
    production: process.env.NODE_ENV === "production",
    fallback: INITIAL_STUDENTS,
  });
  if (!roster.ok) {
    return {
      ok: false,
      response: NextResponse.json({ error: roster.error }, { status: 503 }),
    };
  }
  if (!roster.students.some((s) => s.id === targetStudentId)) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Data siswa tidak ditemukan di database sekolah." },
        { status: 404 }
      ),
    };
  }

  return { ok: true, studentId: targetStudentId };
}

export async function POST(req: NextRequest) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json(
      { error: "Permintaan lintas situs (CSRF) ditolak." },
      { status: 403 }
    );
  }

  try {
    const cloned = req.clone();
    const preview = (await cloned.json()) as { action?: string };
    const target = await resolveTargetStudent(req);
    if (!target.ok) return target.response;

    if (preview.action === "revoke") {
      const version = await bumpReportTokenVersion(target.studentId);
      return NextResponse.json({ ok: true, revoked: true, version });
    }

    const version = await getReportTokenVersion(target.studentId);
    const token = signReportShareToken(target.studentId, 30, version);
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
