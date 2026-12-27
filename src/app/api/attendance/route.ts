import { NextRequest, NextResponse } from "next/server";
import { apiErrorResponse } from "@/lib/server/errors";
import { INITIAL_CLASSES } from "@/data/curriculum";
import { INITIAL_STUDENTS } from "@/data/student-roster";
import { getServerSession, isSameOriginRequest } from "@/lib/auth";
import {
  computeInstructorSummaries,
  deleteClassSessionAttendance,
  getAllStudentsSppSummaries,
  getStudentSppSummary,
  getWorkspacePayload,
  listAttendanceRecords,
  listPublicStudentAttendance,
  restoreClassSessionAttendance,
  upsertClassAttendanceBatch,
} from "@/lib/db/repository";
import { resolveSchoolStudents } from "@/lib/school-roster";
import { isCalendarDateOnOrBeforeTodayWib, isIsoDate } from "@/lib/security";
import type { AttendanceStatus, ClassRoom, StudentRecord } from "@/types/ssci";

const ALLOWED_STATUSES = new Set<AttendanceStatus>([
  "present",
  "excused",
  "absent",
  "holiday",
]);

function isValidCalendarDate(value: string | null | undefined): value is string {
  if (!isIsoDate(value)) return false;
  const dt = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(dt.getTime()) && dt.toISOString().slice(0, 10) === value;
}

async function resolveSchoolRoster(): Promise<
  | { ok: true; students: StudentRecord[]; classIds: string[] }
  | { ok: false; error: string }
> {
  const ws = await getWorkspacePayload();
  const roster = resolveSchoolStudents(ws, {
    production: process.env.NODE_ENV === "production",
    fallback: INITIAL_STUDENTS,
  });
  if (!roster.ok) return roster;
  const classList =
    ws && Array.isArray(ws.classes) && ws.classes.length > 0
      ? (ws.classes as ClassRoom[])
      : INITIAL_CLASSES;
  return {
    ok: true,
    students: roster.students,
    classIds: classList.map((c) => c.id),
  };
}

export async function GET(req: NextRequest) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const search = req.nextUrl.searchParams;
  const requestedStudentId = search.get("studentId")?.trim() || undefined;

  if (session.role !== "admin") {
    const ownStudentId = session.studentId ?? session.id;
    if (requestedStudentId && requestedStudentId !== ownStudentId) {
      return NextResponse.json(
        { error: "Akses ditolak: Anda hanya boleh melihat kehadiran sendiri." },
        { status: 403 }
      );
    }

    const [records, summary] = await Promise.all([
      listPublicStudentAttendance(ownStudentId, 50),
      getStudentSppSummary(ownStudentId),
    ]);

    return NextResponse.json({
      ok: true,
      records,
      summary,
    });
  }

  const classId = search.get("classId")?.trim() || undefined;
  const date = search.get("date")?.trim() || undefined;
  const fromDate = search.get("from")?.trim() || undefined;
  const toDate = search.get("to")?.trim() || undefined;

  if (date && !isValidCalendarDate(date)) {
    return NextResponse.json({ error: "Format tanggal tidak valid." }, { status: 400 });
  }
  if (fromDate && !isValidCalendarDate(fromDate)) {
    return NextResponse.json({ error: "Format tanggal mulai tidak valid." }, { status: 400 });
  }
  if (toDate && !isValidCalendarDate(toDate)) {
    return NextResponse.json({ error: "Format tanggal akhir tidak valid." }, { status: 400 });
  }

  const roster = await resolveSchoolRoster();
  if (!roster.ok) {
    return NextResponse.json({ error: roster.error }, { status: 503 });
  }

  const scopedRecords = await listAttendanceRecords({
    classId,
    date,
    fromDate,
    toDate,
    includeVoided: true,
  });

  const records = requestedStudentId
    ? scopedRecords.filter((row) => row.studentId === requestedStudentId)
    : scopedRecords;

  const summaries = await getAllStudentsSppSummaries(roster.students.map((s) => s.id));

  return NextResponse.json({
    ok: true,
    records,
    instructorSummaries: computeInstructorSummaries(scopedRecords),
    summaries,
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
  if (session.role !== "admin") {
    return NextResponse.json(
      { error: "Forbidden: hanya Admin SSCI yang dapat mencatat daftar hadir." },
      { status: 403 }
    );
  }

  try {
    const body = (await req.json()) as {
      action?: "restore";
      classId?: string;
      sessionDate?: string;
      instructorName?: string;
      entries?: Array<{ studentId?: string; status?: string; note?: string }>;
    };

    const classId = body.classId?.trim() ?? "";
    const sessionDate = body.sessionDate?.trim() ?? "";

    if (body.action === "restore") {
      if (!classId || classId.length > 64 || !isValidCalendarDate(sessionDate)) {
        return NextResponse.json(
          { error: "classId dan sessionDate (YYYY-MM-DD) wajib valid." },
          { status: 400 }
        );
      }
      const restoredCount = await restoreClassSessionAttendance(classId, sessionDate);
      const roster = await resolveSchoolRoster();
      if (!roster.ok) {
        return NextResponse.json({ error: roster.error }, { status: 503 });
      }
      const summaries = await getAllStudentsSppSummaries(roster.students.map((s) => s.id));
      return NextResponse.json({ ok: true, restoredCount, summaries });
    }

    const rawEntries = Array.isArray(body.entries) ? body.entries : [];

    if (!classId || classId.length > 64) {
      return NextResponse.json({ error: "ID kelas tidak valid." }, { status: 400 });
    }
    if (!isCalendarDateOnOrBeforeTodayWib(sessionDate)) {
      return NextResponse.json(
        { error: "Tanggal sesi wajib YYYY-MM-DD dan tidak boleh setelah hari ini (WIB)." },
        { status: 400 }
      );
    }
    if (rawEntries.length === 0 || rawEntries.length > 100) {
      return NextResponse.json(
        { error: "Daftar siswa (1–100 baris) wajib diisi." },
        { status: 400 }
      );
    }

    const roster = await resolveSchoolRoster();
    if (!roster.ok) {
      return NextResponse.json({ error: roster.error }, { status: 503 });
    }
    const validClassSet = new Set(roster.classIds);
    if (!validClassSet.has(classId)) {
      return NextResponse.json(
        { error: `Kelas "${classId}" tidak ditemukan di database sekolah.` },
        { status: 400 }
      );
    }

    const studentsById = new Map(roster.students.map((s) => [s.id, s]));
    const seenStudentIds = new Set<string>();
    const cleanEntries: Array<{
      studentId: string;
      status: AttendanceStatus;
      note: string;
    }> = [];

    for (const item of rawEntries) {
      const sid = item.studentId?.trim() ?? "";
      const st = item.status?.trim() as AttendanceStatus;
      const student = studentsById.get(sid);
      if (!sid || !student) {
        return NextResponse.json(
          { error: `Siswa "${sid}" tidak ditemukan di database sekolah.` },
          { status: 400 }
        );
      }
      if (student.classId !== classId) {
        return NextResponse.json(
          { error: `Siswa "${sid}" tidak terdaftar di kelas ini.` },
          { status: 400 }
        );
      }
      if (seenStudentIds.has(sid)) {
        return NextResponse.json(
          { error: `Duplikasi siswa "${sid}" dalam satu sesi absensi tidak diperbolehkan.` },
          { status: 400 }
        );
      }
      seenStudentIds.add(sid);
      if (!ALLOWED_STATUSES.has(st)) {
        return NextResponse.json(
          { error: `Status kehadiran "${item.status}" tidak valid.` },
          { status: 400 }
        );
      }
      cleanEntries.push({
        studentId: sid,
        status: st,
        note: (item.note ?? "").trim().slice(0, 160),
      });
    }

    const allHoliday = cleanEntries.every((e) => e.status === "holiday");
    const instructorName = (body.instructorName ?? "").trim().slice(0, 80);
    if (!instructorName && !allHoliday) {
      return NextResponse.json(
        { error: "Nama pengajar hari itu wajib diisi (hanya dilihat Admin & Owner)." },
        { status: 400 }
      );
    }

    const saved = await upsertClassAttendanceBatch({
      classId,
      sessionDate,
      instructorName: allHoliday ? "" : instructorName,
      recordedBy: session.name,
      entries: cleanEntries,
    });

    const summaries = await getAllStudentsSppSummaries(roster.students.map((s) => s.id));

    return NextResponse.json({
      ok: true,
      records: saved,
      summaries,
    });
  } catch (error) {
    return apiErrorResponse(error, "/api/attendance", "Gagal menyimpan daftar hadir ke database.");
  }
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
      { error: "Forbidden: hanya Admin SSCI yang dapat menghapus sesi absensi." },
      { status: 403 }
    );
  }

  const search = req.nextUrl.searchParams;
  const classId = search.get("classId")?.trim() ?? "";
  const sessionDate = search.get("sessionDate")?.trim() ?? "";

  if (!classId || classId.length > 64 || !isValidCalendarDate(sessionDate)) {
    return NextResponse.json(
      { error: "classId dan sessionDate (YYYY-MM-DD) wajib valid." },
      { status: 400 }
    );
  }

  const deletedCount = await deleteClassSessionAttendance(classId, sessionDate, session.name);
  const roster = await resolveSchoolRoster();
  if (!roster.ok) {
    return NextResponse.json({ error: roster.error }, { status: 503 });
  }
  const summaries = await getAllStudentsSppSummaries(roster.students.map((s) => s.id));

  return NextResponse.json({
    ok: true,
    deletedCount,
    summaries,
  });
}
