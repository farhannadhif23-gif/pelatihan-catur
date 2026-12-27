import { NextRequest, NextResponse } from "next/server";
import { INITIAL_STUDENTS } from "@/data/student-roster";
import { getServerSession } from "@/lib/auth";
import { buildCoachRadar, getWorkspacePayload } from "@/lib/db/repository";
import { resolveSchoolStudents } from "@/lib/school-roster";

export async function GET(req: NextRequest) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (session.role !== "admin") {
    return NextResponse.json(
      { error: "Hanya Admin SSCI yang dapat melihat Radar Kelemahan Kelas." },
      { status: 403 }
    );
  }

  const classId = req.nextUrl.searchParams.get("classId") ?? undefined;
  const workspace = await getWorkspacePayload();
  const roster = resolveSchoolStudents(workspace, {
    production: process.env.NODE_ENV === "production",
    fallback: INITIAL_STUDENTS,
  });
  if (!roster.ok) {
    return NextResponse.json({ error: roster.error }, { status: 503 });
  }
  const students = roster.students;

  const radar = await buildCoachRadar(students, classId);
  return NextResponse.json({ radar });
}
