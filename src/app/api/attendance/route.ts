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
  upsertClassAttendanceBatch,
} from "@/lib/db/repository";
import type { AttendanceStatus, ClassRoom, StudentRecord } from "@/types/ssci";

const ALLOWED_STATUSES = new Set<AttendanceStatus>([
  "present",
  "excused",
  "absent",
  "holiday",
]);

function isValidCalendarDate(value: string | null | undefined): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const dt = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(dt.getTime()) && dt.toISOString().slice(0, 10) === value;
}

async function resolveSchoolIds(): Promise<{
  studentIds: string[];
  classIds: string[];
}> {
  const ws = await getWorkspacePayload();
  const studentList =
    ws && Array.isArray(ws.students) && ws.students.length > 0
      ? (ws.students as StudentRecord[])
      : INITIAL_STUDENTS;
  const classList =
    ws && Array.isArray(ws.classes) && ws.classes.length > 0
      ? (ws.classes as ClassRoom[])
      : INITIAL_CLASSES;
  return {
    studentIds: studentList.map((s) => s.id),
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

    // Strict student/parent view: ONLY own studentId & NEVER expose instructorName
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

  const [records, allRecordsForOwner, { studentIds }] = await Promise.all([
    listAttendanceRecords({
      classId,
      studentId: requestedStudentId,
      date,
      fromDate,
      toDate,
    }),
    listAttendanceRecords({
      classId,
      fromDate,
      toDate,
    }),
    resolveSchoolIds(),
  ]);

  const [summaries] = await Promise.all([
    getAllStudentsSppSummaries(studentIds),
  ]);

  return NextResponse.json({
    ok: true,
    records,
    instructorSummaries: computeInstructorSummaries(allRecordsForOwner),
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
      classId?: string;
      sessionDate?: string;
      instructorName?: string;
      entries?: Array<{ studentId?: string; status?: string; note?: string }>;
    };

    const classId = body.classId?.trim() ?? "";
    const sessionDate = body.sessionDate?.trim() ?? "";
    const rawEntries = Array.isArray(body.entries) ? body.entries : [];

    if (!classId || classId.length > 64) {
      return NextResponse.json({ error: "ID kelas tidak valid." }, { status: 400 });
    }
    if (!isValidCalendarDate(sessionDate)) {
      return NextResponse.json(
        { error: "Tanggal sesi wajib berformat YYYY-MM-DD yang valid." },
        { status: 400 }
      );
    }
    if (rawEntries.length === 0 || rawEntries.length > 100) {
      return NextResponse.json(
        { error: "Daftar siswa (1–100 baris) wajib diisi." },
        { status: 400 }
      );
    }

    const { studentIds, classIds } = await resolveSchoolIds();
    const validClassSet = new Set(classIds);
    if (!validClassSet.has(classId)) {
      return NextResponse.json(
        { error: `Kelas "${classId}" tidak ditemukan di database sekolah.` },
        { status: 400 }
      );
    }

    const validStudentSet = new Set(studentIds);
    const seenStudentIds = new Set<string>();
    const cleanEntries: Array<{
      studentId: string;
      status: AttendanceStatus;
      note: string;
    }> = [];

    for (const item of rawEntries) {
      const sid = item.studentId?.trim() ?? "";
      const st = item.status?.trim() as AttendanceStatus;
      if (!sid || !validStudentSet.has(sid)) {
        return NextResponse.json(
          { error: `Siswa "${sid}" tidak ditemukan di database sekolah.` },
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
      instructorName: instructorName || "Libur Kelas",
      recordedBy: session.name,
      entries: cleanEntries,
    });

    const summaries = await getAllStudentsSppSummaries(
      Array.from(validStudentSet)
    );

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

  const deletedCount = await deleteClassSessionAttendance(classId, sessionDate);
  const { studentIds } = await resolveSchoolIds();
  const summaries = await getAllStudentsSppSummaries(studentIds);

  return NextResponse.json({
    ok: true,
    deletedCount,
    summaries,
  });
}
