import { NextRequest, NextResponse } from "next/server";
import { apiErrorResponse } from "@/lib/server/errors";
import { INITIAL_CLASSES } from "@/data/curriculum";
import { INITIAL_STUDENTS } from "@/data/student-roster";
import { getServerSession } from "@/lib/auth";
import {
  computeInstructorSummaries,
  getAllStudentsSppSummaries,
  getWorkspacePayload,
  listAttendanceRecords,
  listSppLedgerEntries,
} from "@/lib/db/repository";
import { buildAttendanceSppWorkbookBuffer, isExportRangeAllowed } from "@/lib/excel-recap";
import { resolveSchoolStudents } from "@/lib/school-roster";
import { todayWibIso } from "@/lib/security";
import type { ClassRoom, StudentRecord } from "@/types/ssci";

export const runtime = "nodejs";

function isValidCalendarDate(value: string | null | undefined): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const dt = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(dt.getTime()) && dt.toISOString().slice(0, 10) === value;
}

const QUOTA_LABELS: Record<string, string> = {
  all: "Semua Status",
  low_or_empty: "Perlu Perpanjangan (Sisa <= 1)",
  empty_or_arrears: "Habis / Menunggak (Sisa <= 0)",
};

export async function GET(req: NextRequest) {
  try {
    return await buildExport(req);
  } catch (error) {
    return apiErrorResponse(
      error,
      "/api/spp/export-excel",
      "Gagal membuat file Excel rekap. Coba lagi beberapa saat."
    );
  }
}

async function buildExport(req: NextRequest): Promise<NextResponse> {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (session.role !== "admin") {
    return NextResponse.json(
      { error: "Forbidden: hanya Admin SSCI yang dapat mengekspor rekap Excel sekolah." },
      { status: 403 }
    );
  }

  const sp = req.nextUrl.searchParams;
  const fromDate = sp.get("from")?.trim() || undefined;
  const toDate = sp.get("to")?.trim() || undefined;
  const rawClassId = sp.get("classId")?.trim() || undefined;
  const effectiveClassId =
    rawClassId && rawClassId !== "all" ? rawClassId : undefined;
  const quota = sp.get("quota")?.trim() || "all";

  if (fromDate && !isValidCalendarDate(fromDate)) {
    return NextResponse.json(
      { error: "Format tanggal mulai (from) tidak valid." },
      { status: 400 }
    );
  }
  if (toDate && !isValidCalendarDate(toDate)) {
    return NextResponse.json(
      { error: "Format tanggal akhir (to) tidak valid." },
      { status: 400 }
    );
  }

  if (!isExportRangeAllowed(fromDate, toDate)) {
    return NextResponse.json(
      { error: "Rentang ekspor maksimal satu tahun. Perkecil rentang tanggal." },
      { status: 400 }
    );
  }

  const ws = await getWorkspacePayload();
  const classes: ClassRoom[] =
    ws && Array.isArray(ws.classes) && ws.classes.length > 0
      ? (ws.classes as ClassRoom[])
      : INITIAL_CLASSES;
  const roster = resolveSchoolStudents(ws, {
    production: process.env.NODE_ENV === "production",
    fallback: INITIAL_STUDENTS,
  });
  if (!roster.ok) {
    return NextResponse.json({ error: roster.error }, { status: 503 });
  }
  const allStudents: StudentRecord[] = roster.students;

  const allStudentIds = allStudents.map((s) => s.id);

  const summaries = await getAllStudentsSppSummaries(allStudentIds);

  const filteredStudents = allStudents.filter((stu) => {
    if (effectiveClassId && stu.classId !== effectiveClassId) return false;
    const rem = summaries[stu.id]?.remainingSessions ?? 0;
    if (quota === "low_or_empty") return rem <= 1;
    if (quota === "empty_or_arrears") return rem <= 0;
    return true;
  });

  const selectedStudentIds = new Set(filteredStudents.map((s) => s.id));

  // Filter in the query, never after a row cap: a capped ledger silently shrinks the income total.
  const [rawRecords, rawLedger] = await Promise.all([
    listAttendanceRecords({
      classId: effectiveClassId,
      fromDate,
      toDate,
    }),
    listSppLedgerEntries({
      fromDate,
      toDate,
      studentIds:
        effectiveClassId || quota !== "all" ? Array.from(selectedStudentIds) : undefined,
      limit: null,
    }),
  ]);
  const filteredClasses = effectiveClassId
    ? classes.filter((c) => c.id === effectiveClassId)
    : classes;

  const filteredRecords =
    quota !== "all"
      ? rawRecords.filter((r) => selectedStudentIds.has(r.studentId))
      : rawRecords;

  const filteredLedger = rawLedger;

  const instructorSummaries = computeInstructorSummaries(rawRecords);
  const filterClassName = effectiveClassId
    ? classes.find((c) => c.id === effectiveClassId)?.name ?? effectiveClassId
    : "Semua Kelas";
  const today = todayWibIso();

  const buffer = await buildAttendanceSppWorkbookBuffer({
    generatedDateWib: today,
    fromDate,
    toDate,
    filterClassName,
    filterQuotaLabel: QUOTA_LABELS[quota] ?? "Semua Status",
    exportedBy: session.name,
    classes: filteredClasses,
    students: filteredStudents.map((s) => ({
      id: s.id,
      name: s.name,
      username: s.username,
      classId: s.classId,
    })),
    summaries,
    records: filteredRecords,
    instructorSummaries,
    ledger: filteredLedger,
  });

  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="Rekap_Absensi_SPP_SSCI_${today}.xlsx"`,
      "Cache-Control": "private, no-store, max-age=0",
    },
  });
}
