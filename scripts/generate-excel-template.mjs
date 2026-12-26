import fs from "fs";
import path from "path";
import ExcelJS from "exceljs";
import { buildAttendanceSppWorkbookBuffer } from "../src/lib/excel-recap.ts";

const ROOT = process.cwd();
const STORE_PATH = path.join(ROOT, "data", "ssci-v3-store.json");
const OUT_DIR = path.join(ROOT, "templates");
const OUT_FILE = path.join(OUT_DIR, "Template_Rekap_Absensi_SPP_SSCI.xlsx");

const FALLBACK_CLASSES = [
  {
    id: "cls-basic-sabtu-1",
    name: "Kelas Basic Sabtu Sesi 1",
    schedule: "Sabtu, Sesi 1",
    level: "01 Basic (Pemula)",
    coachName: "Admin SSCI",
  },
  {
    id: "cls-inter-sabtu-2",
    name: "Kelas Intermediate Sabtu Sesi 2",
    schedule: "Sabtu, Sesi 2",
    level: "02 Intermediate (Taktik)",
    coachName: "Admin SSCI",
  },
  {
    id: "cls-basic-minggu-1",
    name: "Kelas Basic Minggu Sesi 1",
    schedule: "Minggu, Sesi 1",
    level: "01 Basic (Pemula)",
    coachName: "Admin SSCI",
  },
  {
    id: "cls-basic-minggu-2",
    name: "Kelas Basic Minggu Sesi 2",
    schedule: "Minggu, Sesi 2",
    level: "01 Basic (Pemula)",
    coachName: "Admin SSCI",
  },
];

const FALLBACK_STUDENTS = [
  {
    id: "stu-contoh-1",
    name: "Siswa Contoh 1",
    username: "siswa.contoh1@ssci.id",
    classId: "cls-basic-sabtu-1",
  },
  {
    id: "stu-contoh-2",
    name: "Nayla Putri Rahmawati [CONTOH]",
    username: "naylaputri@ssci.id",
    classId: "cls-inter-sabtu-2",
  },
  {
    id: "stu-contoh-3",
    name: "Farhan Wijaya [CONTOH]",
    username: "farhanwijaya@ssci.id",
    classId: "cls-basic-minggu-1",
  },
];

function computeLocalSummaries(students, records, ledger) {
  const summaries = {};
  for (const stu of students) {
    const stuAtt = records.filter((r) => r.studentId === stu.id);
    const stuLed = ledger.filter((l) => l.studentId === stu.id);

    let totalPurchasedSessions = 0;
    for (const l of stuLed) {
      totalPurchasedSessions += Number(l.deltaSessions) || 0;
    }

    let usedPresentSessions = 0;
    let usedAbsentSessions = 0;
    let excusedSessions = 0;
    let holidaySessions = 0;

    for (const r of stuAtt) {
      if (r.status === "present") usedPresentSessions++;
      else if (r.status === "absent") usedAbsentSessions++;
      else if (r.status === "excused") excusedSessions++;
      else if (r.status === "holiday") holidaySessions++;
    }

    const totalDeductedSessions = usedPresentSessions + usedAbsentSessions;
    summaries[stu.id] = {
      totalPurchasedSessions,
      usedPresentSessions,
      usedAbsentSessions,
      totalDeductedSessions,
      excusedSessions,
      holidaySessions,
      remainingSessions: totalPurchasedSessions - totalDeductedSessions,
    };
  }
  return summaries;
}

function computeLocalInstructorSummaries(records) {
  const sessionMap = new Map();
  for (const row of records) {
    const instructor = (row.instructorName || "Belum dicatat").trim();
    const key = `${row.classId}::${row.sessionDate}::${instructor.toLowerCase()}`;
    const isHoliday = row.status === "holiday";
    const existing = sessionMap.get(key);
    if (!existing) {
      sessionMap.set(key, {
        instructorName: instructor,
        sessionDate: row.sessionDate,
        isHolidayOnly: isHoliday,
      });
    } else if (!isHoliday) {
      existing.isHolidayOnly = false;
    }
  }

  const byInst = new Map();
  for (const sess of sessionMap.values()) {
    const k = sess.instructorName.toLowerCase();
    let agg = byInst.get(k);
    if (!agg) {
      agg = {
        instructorName: sess.instructorName,
        activeSessions: 0,
        holidaySessions: 0,
        dates: new Set(),
      };
      byInst.set(k, agg);
    }
    if (sess.isHolidayOnly) agg.holidaySessions++;
    else agg.activeSessions++;
    agg.dates.add(sess.sessionDate);
  }

  return Array.from(byInst.values()).map((item) => ({
    instructorName: item.instructorName,
    activeSessions: item.activeSessions,
    holidaySessions: item.holidaySessions,
    dates: Array.from(item.dates).sort((a, b) => b.localeCompare(a)),
  }));
}

async function main() {
  let classes = FALLBACK_CLASSES;
  let students = FALLBACK_STUDENTS;
  let records = [];
  let ledger = [];

  if (fs.existsSync(STORE_PATH)) {
    try {
      const raw = JSON.parse(fs.readFileSync(STORE_PATH, "utf8"));
      const ws = raw?.workspaceState;
      if (ws?.classes?.length) classes = ws.classes;
      if (ws?.students?.length) {
        students = ws.students.map((s) => ({
          id: s.id,
          name: s.name,
          username: s.username,
          classId: s.classId,
        }));
      }
      if (Array.isArray(raw?.attendanceRecords)) {
        records = raw.attendanceRecords;
      }
      if (Array.isArray(raw?.sppLedger)) {
        ledger = raw.sppLedger;
      }
    } catch {
      // use fallback data
    }
  }

  // If store has no attendance/ledger yet, add clearly labeled sample rows so template shows formatting & formulas
  if (records.length === 0 && students.length > 0) {
    const firstStu = students[0];
    const secondStu = students[1] ?? students[0];
    records = [
      {
        id: "sample-att-1",
        classId: firstStu.classId,
        studentId: firstStu.id,
        sessionDate: "2026-12-06",
        status: "present",
        sppDeducted: 1,
        instructorName: "Admin SSCI [CONTOH]",
        note: "[CONTOH] Latihan pembukaan & garpu kuda",
      },
      {
        id: "sample-att-2",
        classId: secondStu.classId,
        studentId: secondStu.id,
        sessionDate: "2026-12-06",
        status: "excused",
        sppDeducted: 0,
        instructorName: "Admin SSCI [CONTOH]",
        note: "[CONTOH] Izin acara keluarga (SPP utuh)",
      },
    ];
  }

  if (ledger.length === 0 && students.length > 0) {
    const firstStu = students[0];
    const secondStu = students[1] ?? students[0];
    ledger = [
      {
        id: "sample-spp-1",
        studentId: firstStu.id,
        deltaSessions: 4,
        amountIdr: 350000,
        paymentDate: "2026-12-01",
        note: "[CONTOH] Paket 4 Sesi (1 Bulan)",
        recordedBy: "Admin SSCI",
      },
      {
        id: "sample-spp-2",
        studentId: secondStu.id,
        deltaSessions: 8,
        amountIdr: 650000,
        paymentDate: "2026-12-02",
        note: "[CONTOH] Paket 8 Sesi (2 Bulan)",
        recordedBy: "Admin SSCI",
      },
    ];
  }

  const summaries = computeLocalSummaries(students, records, ledger);
  const instructorSummaries = computeLocalInstructorSummaries(records);
  const today = new Date().toLocaleDateString("en-CA", {
    timeZone: "Asia/Jakarta",
  });

  const buffer = await buildAttendanceSppWorkbookBuffer({
    generatedDateWib: today,
    filterClassName: "Semua Kelas (Template Siap Pakai)",
    filterQuotaLabel: "Semua Status",
    exportedBy: "Template Generator SSCI",
    classes,
    students,
    summaries,
    records,
    instructorSummaries,
    ledger,
  });

  if (!fs.existsSync(OUT_DIR)) {
    fs.mkdirSync(OUT_DIR, { recursive: true });
  }
  fs.writeFileSync(OUT_FILE, buffer);

  // Read back generated workbook with ExcelJS to prove validity
  const checkWb = new ExcelJS.Workbook();
  await checkWb.xlsx.readFile(OUT_FILE);
  console.log(`Generated: ${OUT_FILE} (${buffer.byteLength} bytes)`);
  for (const ws of checkWb.worksheets) {
    console.log(`- Sheet "${ws.name}": ${ws.rowCount} rows x ${ws.columnCount} cols`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
