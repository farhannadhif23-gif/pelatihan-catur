import { NextRequest, NextResponse } from "next/server";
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
import { buildAttendanceSppWorkbookBuffer } from "@/lib/excel-recap";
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

  const ws = await getWorkspacePayload();
  const classes: ClassRoom[] =
    ws && Array.isArray(ws.classes) && ws.classes.length > 0
      ? (ws.classes as ClassRoom[])
      : INITIAL_CLASSES;
  const allStudents: StudentRecord[] =
    ws && Array.isArray(ws.students) && ws.students.length > 0
      ? (ws.students as StudentRecord[])
      : INITIAL_STUDENTS;

  const allStudentIds = allStudents.map((s) => s.id);

  const [summaries, rawRecords, rawLedger] = await Promise.all([
    getAllStudentsSppSummaries(allStudentIds),
    listAttendanceRecords({
      classId: effectiveClassId,
      fromDate,
      toDate,
    }),
    listSppLedgerEntries({ limit: 500 }),
  ]);

  const filteredStudents = allStudents.filter((stu) => {
    if (effectiveClassId && stu.classId !== effectiveClassId) return false;
    const rem = summaries[stu.id]?.remainingSessions ?? 0;
    if (quota === "low_or_empty") return rem <= 1;
    if (quota === "empty_or_arrears") return rem <= 0;
    return true;
  });

  const selectedStudentIds = new Set(filteredStudents.map((s) => s.id));
  const filteredClasses = effectiveClassId
    ? classes.filter((c) => c.id === effectiveClassId)
    : classes;

  const filteredRecords =
    quota !== "all"
      ? rawRecords.filter((r) => selectedStudentIds.has(r.studentId))
      : rawRecords;

  const filteredLedger = rawLedger.filter((entry) => {
    if (
      (effectiveClassId || quota !== "all") &&
      !selectedStudentIds.has(entry.studentId)
    ) {
      return false;
    }
    if (fromDate && entry.paymentDate < fromDate) return false;
    if (toDate && entry.paymentDate > toDate) return false;
    return true;
  });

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
