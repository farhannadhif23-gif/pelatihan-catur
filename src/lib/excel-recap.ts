import ExcelJS from "exceljs";
import { diffDaysIso } from "@/lib/security";

export interface ExcelRecapClass {
  id: string;
  name: string;
  schedule: string;
  level: string;
  coachName: string;
}

export interface ExcelRecapStudent {
  id: string;
  name: string;
  username: string;
  classId: string;
}

export interface ExcelRecapSummary {
  totalPurchasedSessions: number;
  usedPresentSessions: number;
  usedAbsentSessions: number;
  totalDeductedSessions: number;
  excusedSessions: number;
  holidaySessions: number;
  remainingSessions: number;
}

export interface ExcelRecapAttendanceRecord {
  id: string;
  classId: string;
  studentId: string;
  sessionDate: string;
  status: "present" | "excused" | "absent" | "holiday";
  sppDeducted: 0 | 1;
  instructorName: string;
  note: string;
}

export interface ExcelRecapInstructorSummary {
  instructorName: string;
  activeSessions: number;
  holidaySessions: number;
  dates: string[];
}

export interface ExcelRecapLedgerEntry {
  id: string;
  studentId: string;
  deltaSessions: number;
  amountIdr?: number | null;
  paymentDate: string;
  note: string;
  recordedBy?: string;
}

export interface ExcelRecapInput {
  generatedDateWib: string;
  fromDate?: string;
  toDate?: string;
  filterClassName?: string;
  filterQuotaLabel?: string;
  exportedBy: string;
  classes: ExcelRecapClass[];
  students: ExcelRecapStudent[];
  summaries: Record<string, ExcelRecapSummary>;
  records: ExcelRecapAttendanceRecord[];
  instructorSummaries: ExcelRecapInstructorSummary[];
  ledger: ExcelRecapLedgerEntry[];
}

const FONT_NAME = "Calibri";
const COLOR_NAVY = "FF161B26";
const COLOR_SLATE_HEADER = "FF1E293B";
const COLOR_CRIMSON = "FFC04954";
const COLOR_BORDER = "FFD6D3CD";
const COLOR_ZEBRA = "FFFAF8F5";
const COLOR_WHITE = "FFFFFFFF";
const COLOR_TOTAL_BG = "FFF1EDE8";
const COLOR_SUBTITLE_TEXT = "FFE2E8F0";

const THIN_BORDER: ExcelJS.Borders = {
  top: { style: "thin", color: { argb: COLOR_BORDER } },
  left: { style: "thin", color: { argb: COLOR_BORDER } },
  bottom: { style: "thin", color: { argb: COLOR_BORDER } },
  right: { style: "thin", color: { argb: COLOR_BORDER } },
  diagonal: {},
};

const TOTAL_BORDER: ExcelJS.Borders = {
  top: { style: "medium", color: { argb: COLOR_NAVY } },
  left: { style: "thin", color: { argb: COLOR_BORDER } },
  bottom: { style: "double", color: { argb: COLOR_NAVY } },
  right: { style: "thin", color: { argb: COLOR_BORDER } },
  diagonal: {},
};

function safeExcelText(value: string | null | undefined): string {
  const raw = (value ?? "").toString();
  const trimmed = raw.trimStart();
  if (/^[=+\-@\t\r]/.test(trimmed)) {
    return `'${raw}`;
  }
  return raw;
}

/** Sanitize user-entered text only; an empty value falls back to a literal placeholder. */
export function cellText(value: string | null | undefined, fallback = "-"): string {
  const raw = (value ?? "").trim();
  return raw ? safeExcelText(value) : fallback;
}

/** Income shown in the report: top-ups only. A negative correction must never inflate it. */
export function sumRecordedIncome(
  entries: ReadonlyArray<{ amountIdr?: number | null; deltaSessions?: number | null }>
): number {
  return entries.reduce((sum, entry) => {
    const delta = Number(entry.deltaSessions) || 0;
    return delta > 0 ? sum + (Number(entry.amountIdr) || 0) : sum;
  }, 0);
}

const MAX_EXPORT_DAYS = 365;

/** Exports are capped at one year of history so the workbook stays small enough to build in memory. */
export function isExportRangeAllowed(fromDate?: string, toDate?: string): boolean {
  if (!fromDate || !toDate) return true;
  const days = diffDaysIso(fromDate, toDate);
  return days >= 0 && days <= MAX_EXPORT_DAYS;
}

function getQuotaStyle(remaining: number): {
  label: string;
  bg: string;
  fg: string;
} {
  if (remaining <= 0) {
    return {
      label: "Habis / Menunggak",
      bg: "FFFEF3F2",
      fg: "FFB42318",
    };
  }
  if (remaining === 1) {
    return {
      label: "Hampir Habis",
      bg: "FFFEF9C3",
      fg: "FF92400E",
    };
  }
  return {
    label: "Aman",
    bg: "FFEDF8F2",
    fg: "FF176644",
  };
}

function getAttendanceStatusStyle(
  status: ExcelRecapAttendanceRecord["status"]
): { label: string; bg: string; fg: string } {
  switch (status) {
    case "present":
      return { label: "Hadir", bg: "FFEDF8F2", fg: "FF176644" };
    case "excused":
      return { label: "Izin", bg: "FFE0F2FE", fg: "FF0369A1" };
    case "absent":
      return { label: "Alpa", bg: "FFFEF3F2", fg: "FFB42318" };
    case "holiday":
      return { label: "Libur", bg: "FFF1F5F9", fg: "FF334155" };
  }
}

function applyBanner(
  ws: ExcelJS.Worksheet,
  lastColLetter: string,
  title: string,
  subtitle: string
) {
  ws.mergeCells(`A1:${lastColLetter}1`);
  const titleRow = ws.getRow(1);
  titleRow.height = 30;
  const titleCell = ws.getCell("A1");
  titleCell.value = title;
  titleCell.font = {
    name: FONT_NAME,
    size: 14,
    bold: true,
    color: { argb: COLOR_WHITE },
  };
  titleCell.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: COLOR_NAVY },
  };
  titleCell.alignment = {
    vertical: "middle",
    horizontal: "left",
    indent: 1,
  };

  ws.mergeCells(`A2:${lastColLetter}2`);
  const subRow = ws.getRow(2);
  subRow.height = 20;
  const subCell = ws.getCell("A2");
  subCell.value = subtitle;
  subCell.font = {
    name: FONT_NAME,
    size: 10,
    color: { argb: COLOR_SUBTITLE_TEXT },
  };
  subCell.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: COLOR_NAVY },
  };
  subCell.alignment = {
    vertical: "middle",
    horizontal: "left",
    indent: 1,
  };

  ws.mergeCells(`A3:${lastColLetter}3`);
  const accentRow = ws.getRow(3);
  accentRow.height = 4;
  ws.getCell("A3").fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: COLOR_CRIMSON },
  };

  ws.getRow(4).height = 8;
}

function styleTableHeader(row: ExcelJS.Row, colCount: number) {
  row.height = 26;
  for (let c = 1; c <= colCount; c++) {
    const cell = row.getCell(c);
    cell.font = {
      name: FONT_NAME,
      size: 10,
      bold: true,
      color: { argb: COLOR_WHITE },
    };
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: COLOR_SLATE_HEADER },
    };
    cell.border = {
      top: { style: "thin", color: { argb: COLOR_SLATE_HEADER } },
      bottom: { style: "thin", color: { argb: COLOR_SLATE_HEADER } },
      left: { style: "thin", color: { argb: "FF334155" } },
      right: { style: "thin", color: { argb: "FF334155" } },
    };
    cell.alignment = {
      vertical: "middle",
      horizontal: c === 1 ? "center" : "left",
      wrapText: true,
    };
  }
}

function applyZebraCell(
  cell: ExcelJS.Cell,
  rowIndex: number,
  horizontal: ExcelJS.Alignment["horizontal"] = "left",
  bold = false
) {
  cell.font = {
    name: FONT_NAME,
    size: 10,
    bold,
    color: { argb: COLOR_NAVY },
  };
  cell.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: rowIndex % 2 === 1 ? COLOR_ZEBRA : COLOR_WHITE },
  };
  cell.border = THIN_BORDER;
  cell.alignment = {
    vertical: "middle",
    horizontal,
    wrapText: true,
  };
}

function configurePrintSetup(ws: ExcelJS.Worksheet) {
  ws.views = ws.views ?? [];
  ws.pageSetup = {
    orientation: "landscape",
    paperSize: 9, // A4
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    margins: {
      left: 0.4,
      right: 0.4,
      top: 0.5,
      bottom: 0.5,
      header: 0.2,
      footer: 0.2,
    },
  };
}

export async function buildAttendanceSppWorkbookBuffer(
  input: ExcelRecapInput
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = safeExcelText(input.exportedBy || "Admin SSCI");
  wb.created = new Date();
  wb.modified = new Date();

  const classMap = new Map<string, ExcelRecapClass>();
  for (const cls of input.classes) {
    classMap.set(cls.id, cls);
  }
  const studentMap = new Map<string, ExcelRecapStudent>();
  for (const stu of input.students) {
    studentMap.set(stu.id, stu);
  }

  const periodLabel =
    input.fromDate && input.toDate
      ? `${input.fromDate} s/d ${input.toDate}`
      : input.fromDate
      ? `Mulai ${input.fromDate}`
      : input.toDate
      ? `Sampai ${input.toDate}`
      : "Semua Periode";
  const filterClassLabel = safeExcelText(input.filterClassName || "Semua Kelas");
  const filterQuotaLabel = safeExcelText(input.filterQuotaLabel || "Semua Status");
  const exportedByLabel = safeExcelText(input.exportedBy || "Admin SSCI");
  const subtitle = `Periode: ${periodLabel}  |  Kelas: ${filterClassLabel}  |  Kuota: ${filterQuotaLabel}  |  Dicetak: ${input.generatedDateWib} WIB oleh ${exportedByLabel}`;

  // ============================================================================
  // SHEET 1..4 CREATION ORDER
  // ============================================================================
  const wsSummary = wb.addWorksheet("Ringkasan & KPI", {
    properties: { tabColor: { argb: COLOR_NAVY } },
  });
  const wsStudents = wb.addWorksheet("Kuota SPP Siswa", {
    properties: { tabColor: { argb: "FF176644" } },
  });
  const wsAttendance = wb.addWorksheet("Log Absensi Harian", {
    properties: { tabColor: { argb: COLOR_CRIMSON } },
  });
  const wsLedger = wb.addWorksheet("Riwayat Top-Up SPP", {
    properties: { tabColor: { argb: "FF0E7490" } },
  });

  // ============================================================================
  // SHEET 2: KUOTA SPP SISWA
  // ============================================================================
  wsStudents.columns = [
    { width: 6 },
    { width: 26 },
    { width: 28 },
    { width: 28 },
    { width: 14 },
    { width: 12 },
    { width: 12 },
    { width: 14 },
    { width: 13 },
    { width: 21 },
  ];
  applyBanner(
    wsStudents,
    "J",
    "SEKOLAH SATYA CATUR INDONESIA (SSCI) — KUOTA SPP SISWA",
    subtitle
  );

  const stuHeaders = [
    "No",
    "Nama Siswa",
    "Username",
    "Kelas",
    "Total Top-Up",
    "Hadir (-1)",
    "Alpa (-1)",
    "Izin/Libur (0)",
    "Sisa SPP",
    "Status Kuota",
  ];
  const stuHeaderRow = wsStudents.getRow(5);
  stuHeaders.forEach((h, i) => {
    stuHeaderRow.getCell(i + 1).value = h;
  });
  styleTableHeader(stuHeaderRow, 10);
  for (let c = 5; c <= 9; c++) {
    stuHeaderRow.getCell(c).alignment = {
      vertical: "middle",
      horizontal: "right",
      wrapText: true,
    };
  }
  stuHeaderRow.getCell(10).alignment = {
    vertical: "middle",
    horizontal: "center",
    wrapText: true,
  };

  const firstDataRow = 6;
  const stuCount = input.students.length;
  const lastStuRow = firstDataRow + stuCount - 1;

  let aggTopUp = 0;
  let aggPresent = 0;
  let aggAbsent = 0;
  let aggExcusedHoliday = 0;
  let aggRemaining = 0;
  let kpiLowCount = 0;
  let kpiEmptyCount = 0;

  if (stuCount === 0) {
    wsStudents.mergeCells("A6:J6");
    const emptyRow = wsStudents.getRow(6);
    emptyRow.height = 24;
    const cell = wsStudents.getCell("A6");
    cell.value = "Belum ada data siswa yang sesuai filter.";
    applyZebraCell(cell, 0, "center");
  } else {
    input.students.forEach((stu, idx) => {
      const r = firstDataRow + idx;
      const row = wsStudents.getRow(r);
      row.height = 22;
      const clsName = classMap.get(stu.classId)?.name ?? stu.classId;
      const sum = input.summaries[stu.id] ?? {
        totalPurchasedSessions: 0,
        usedPresentSessions: 0,
        usedAbsentSessions: 0,
        totalDeductedSessions: 0,
        excusedSessions: 0,
        holidaySessions: 0,
        remainingSessions: 0,
      };
      const excusedHoliday =
        (sum.excusedSessions ?? 0) + (sum.holidaySessions ?? 0);
      const remaining =
        (sum.totalPurchasedSessions ?? 0) -
        (sum.usedPresentSessions ?? 0) -
        (sum.usedAbsentSessions ?? 0);
      const qStyle = getQuotaStyle(remaining);

      aggTopUp += sum.totalPurchasedSessions ?? 0;
      aggPresent += sum.usedPresentSessions ?? 0;
      aggAbsent += sum.usedAbsentSessions ?? 0;
      aggExcusedHoliday += excusedHoliday;
      aggRemaining += remaining;
      if (remaining === 1) kpiLowCount++;
      if (remaining <= 0) kpiEmptyCount++;

      row.getCell(1).value = idx + 1;
      applyZebraCell(row.getCell(1), idx, "center");

      row.getCell(2).value = safeExcelText(stu.name);
      applyZebraCell(row.getCell(2), idx, "left", true);

      row.getCell(3).value = safeExcelText(stu.username);
      applyZebraCell(row.getCell(3), idx, "left");

      row.getCell(4).value = safeExcelText(clsName);
      applyZebraCell(row.getCell(4), idx, "left");

      const numValues = [
        sum.totalPurchasedSessions ?? 0,
        sum.usedPresentSessions ?? 0,
        sum.usedAbsentSessions ?? 0,
        excusedHoliday,
      ];
      numValues.forEach((val, nIdx) => {
        const c = row.getCell(5 + nIdx);
        c.value = val;
        applyZebraCell(c, idx, "right");
        c.numFmt = "#,##0";
      });

      const remCell = row.getCell(9);
      remCell.value = {
        formula: `E${r}-F${r}-G${r}`,
        result: remaining,
      };
      applyZebraCell(remCell, idx, "right", true);
      remCell.numFmt = "#,##0";

      const statusCell = row.getCell(10);
      statusCell.value = {
        formula: `IF(I${r}<=0,"Habis / Menunggak",IF(I${r}=1,"Hampir Habis","Aman"))`,
        result: qStyle.label,
      };
      statusCell.font = {
        name: FONT_NAME,
        size: 10,
        bold: true,
        color: { argb: qStyle.fg },
      };
      statusCell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: qStyle.bg },
      };
      statusCell.border = THIN_BORDER;
      statusCell.alignment = { vertical: "middle", horizontal: "center" };
    });

    const totalRowIdx = lastStuRow + 1;
    const totalRow = wsStudents.getRow(totalRowIdx);
    totalRow.height = 24;
    wsStudents.mergeCells(`A${totalRowIdx}:D${totalRowIdx}`);
    totalRow.getCell(1).value = `TOTAL (${stuCount} Siswa)`;

    const totalExpected = [
      aggTopUp,
      aggPresent,
      aggAbsent,
      aggExcusedHoliday,
      aggRemaining,
    ];
    const colLetters = ["E", "F", "G", "H", "I"];
    colLetters.forEach((colLetter, i) => {
      const c = totalRow.getCell(5 + i);
      c.value = {
        formula: `SUM(${colLetter}${firstDataRow}:${colLetter}${lastStuRow})`,
        result: totalExpected[i],
      };
      c.numFmt = "#,##0";
    });
    totalRow.getCell(10).value = "Otomatis per baris";

    for (let c = 1; c <= 10; c++) {
      const cell = totalRow.getCell(c);
      cell.font = {
        name: FONT_NAME,
        size: 10,
        bold: true,
        color: { argb: COLOR_NAVY },
      };
      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: COLOR_TOTAL_BG },
      };
      cell.border = TOTAL_BORDER;
      cell.alignment = {
        vertical: "middle",
        horizontal: c >= 5 && c <= 9 ? "right" : c === 10 ? "center" : "left",
        indent: c === 1 ? 1 : 0,
      };
    }
  }

  wsStudents.views = [{ state: "frozen", xSplit: 0, ySplit: 5 }];
  wsStudents.autoFilter = {
    from: "A5",
    to: `J${Math.max(5, lastStuRow)}`,
  };
  configurePrintSetup(wsStudents);

  // ============================================================================
  // SHEET 3: LOG ABSENSI HARIAN
  // ============================================================================
  wsAttendance.columns = [
    { width: 6 },
    { width: 14 },
    { width: 26 },
    { width: 24 },
    { width: 12 },
    { width: 14 },
    { width: 22 },
    { width: 34 },
  ];
  applyBanner(
    wsAttendance,
    "H",
    "SEKOLAH SATYA CATUR INDONESIA (SSCI) — LOG ABSENSI HARIAN",
    subtitle
  );

  const attHeaders = [
    "No",
    "Tanggal (WIB)",
    "Kelas",
    "Nama Siswa",
    "Status",
    "Potongan SPP",
    "Pengajar (Internal)",
    "Catatan",
  ];
  const attHeaderRow = wsAttendance.getRow(5);
  attHeaders.forEach((h, i) => {
    attHeaderRow.getCell(i + 1).value = h;
  });
  styleTableHeader(attHeaderRow, 8);
  attHeaderRow.getCell(2).alignment = { vertical: "middle", horizontal: "center" };
  attHeaderRow.getCell(5).alignment = { vertical: "middle", horizontal: "center" };
  attHeaderRow.getCell(6).alignment = { vertical: "middle", horizontal: "right" };

  const recCount = input.records.length;
  const lastRecRow = firstDataRow + recCount - 1;
  let totalDeductedLog = 0;

  if (recCount === 0) {
    wsAttendance.mergeCells("A6:H6");
    const emptyRow = wsAttendance.getRow(6);
    emptyRow.height = 24;
    const cell = wsAttendance.getCell("A6");
    cell.value = "Belum ada log absensi pada periode ini.";
    applyZebraCell(cell, 0, "center");
  } else {
    input.records.forEach((rec, idx) => {
      const r = firstDataRow + idx;
      const row = wsAttendance.getRow(r);
      row.height = 22;
      const clsName = classMap.get(rec.classId)?.name ?? rec.classId;
      const stuName = studentMap.get(rec.studentId)?.name ?? rec.studentId;
      const stStyle = getAttendanceStatusStyle(rec.status);
      const deduction = rec.sppDeducted === 1 ? -1 : 0;
      totalDeductedLog += deduction;

      row.getCell(1).value = idx + 1;
      applyZebraCell(row.getCell(1), idx, "center");

      row.getCell(2).value = rec.sessionDate;
      applyZebraCell(row.getCell(2), idx, "center");

      row.getCell(3).value = safeExcelText(clsName);
      applyZebraCell(row.getCell(3), idx, "left");

      row.getCell(4).value = safeExcelText(stuName);
      applyZebraCell(row.getCell(4), idx, "left", true);

      const stCell = row.getCell(5);
      stCell.value = stStyle.label;
      stCell.font = {
        name: FONT_NAME,
        size: 10,
        bold: true,
        color: { argb: stStyle.fg },
      };
      stCell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: stStyle.bg },
      };
      stCell.border = THIN_BORDER;
      stCell.alignment = { vertical: "middle", horizontal: "center" };

      const dedCell = row.getCell(6);
      dedCell.value = deduction;
      applyZebraCell(dedCell, idx, "right", deduction !== 0);
      dedCell.numFmt = "0;-1;0";

      row.getCell(7).value = safeExcelText(rec.instructorName || "Belum dicatat");
      applyZebraCell(row.getCell(7), idx, "left");

      row.getCell(8).value = cellText(rec.note);
      applyZebraCell(row.getCell(8), idx, "left");
    });

    const totalRowIdx = lastRecRow + 1;
    const totalRow = wsAttendance.getRow(totalRowIdx);
    totalRow.height = 24;
    wsAttendance.mergeCells(`A${totalRowIdx}:E${totalRowIdx}`);
    totalRow.getCell(1).value = `TOTAL LOG (${recCount} Catatan)`;
    const totalDedCell = totalRow.getCell(6);
    totalDedCell.value = {
      formula: `SUM(F${firstDataRow}:F${lastRecRow})`,
      result: totalDeductedLog,
    };
    totalDedCell.numFmt = "#,##0";
    wsAttendance.mergeCells(`G${totalRowIdx}:H${totalRowIdx}`);
    totalRow.getCell(7).value = "Catatan: -1 per sesi Hadir / Alpa";

    for (let c = 1; c <= 8; c++) {
      const cell = totalRow.getCell(c);
      cell.font = {
        name: FONT_NAME,
        size: 10,
        bold: true,
        color: { argb: COLOR_NAVY },
      };
      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: COLOR_TOTAL_BG },
      };
      cell.border = TOTAL_BORDER;
      cell.alignment = {
        vertical: "middle",
        horizontal: c === 6 ? "right" : "left",
        indent: c === 1 ? 1 : 0,
      };
    }
  }

  wsAttendance.views = [{ state: "frozen", xSplit: 0, ySplit: 5 }];
  wsAttendance.autoFilter = {
    from: "A5",
    to: `H${Math.max(5, lastRecRow)}`,
  };
  configurePrintSetup(wsAttendance);

  // ============================================================================
  // SHEET 4: RIWAYAT TOP-UP SPP
  // ============================================================================
  wsLedger.columns = [
    { width: 6 },
    { width: 15 },
    { width: 25 },
    { width: 26 },
    { width: 18 },
    { width: 14 },
    { width: 32 },
    { width: 20 },
  ];
  applyBanner(
    wsLedger,
    "H",
    "SEKOLAH SATYA CATUR INDONESIA (SSCI) — RIWAYAT TOP-UP SPP",
    subtitle
  );

  const ledHeaders = [
    "No",
    "Tanggal Bayar",
    "Nama Siswa",
    "Kelas",
    "Nominal (Rp)",
    "Tambah Sesi",
    "Keterangan",
    "Dicatat Oleh",
  ];
  const ledHeaderRow = wsLedger.getRow(5);
  ledHeaders.forEach((h, i) => {
    ledHeaderRow.getCell(i + 1).value = h;
  });
  styleTableHeader(ledHeaderRow, 8);
  ledHeaderRow.getCell(2).alignment = { vertical: "middle", horizontal: "center" };
  ledHeaderRow.getCell(5).alignment = { vertical: "middle", horizontal: "right" };
  ledHeaderRow.getCell(6).alignment = { vertical: "middle", horizontal: "right" };

  const ledCount = input.ledger.length;
  const lastLedRow = firstDataRow + ledCount - 1;
  let totalAmountIdr = 0;
  let totalDeltaSessions = 0;

  if (ledCount === 0) {
    wsLedger.mergeCells("A6:H6");
    const emptyRow = wsLedger.getRow(6);
    emptyRow.height = 24;
    const cell = wsLedger.getCell("A6");
    cell.value = "Belum ada riwayat transaksi top-up SPP pada periode ini.";
    applyZebraCell(cell, 0, "center");
  } else {
    input.ledger.forEach((entry, idx) => {
      const r = firstDataRow + idx;
      const row = wsLedger.getRow(r);
      row.height = 22;
      const stu = studentMap.get(entry.studentId);
      const clsName = stu ? classMap.get(stu.classId)?.name ?? stu.classId : "";
      const amt = entry.amountIdr ?? 0;
      const delta = Number(entry.deltaSessions) || 0;
      totalAmountIdr += amt;
      totalDeltaSessions += delta;

      row.getCell(1).value = idx + 1;
      applyZebraCell(row.getCell(1), idx, "center");

      row.getCell(2).value = entry.paymentDate;
      applyZebraCell(row.getCell(2), idx, "center");

      row.getCell(3).value = safeExcelText(stu?.name ?? entry.studentId);
      applyZebraCell(row.getCell(3), idx, "left", true);

      row.getCell(4).value = cellText(clsName);
      applyZebraCell(row.getCell(4), idx, "left");

      const amtCell = row.getCell(5);
      amtCell.value = amt;
      applyZebraCell(amtCell, idx, "right");
      amtCell.numFmt = '"Rp "#,##0';

      const deltaCell = row.getCell(6);
      deltaCell.value = delta;
      deltaCell.font = {
        name: FONT_NAME,
        size: 10,
        bold: true,
        color: { argb: delta >= 0 ? "FF176644" : "FFB42318" },
      };
      deltaCell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: delta >= 0 ? "FFEDF8F2" : "FFFEF3F2" },
      };
      deltaCell.border = THIN_BORDER;
      deltaCell.alignment = { vertical: "middle", horizontal: "right" };
      deltaCell.numFmt = "+#,##0;-#,##0;0";

      row.getCell(7).value = safeExcelText(entry.note || "Top-up SPP");
      applyZebraCell(row.getCell(7), idx, "left");

      row.getCell(8).value = safeExcelText(entry.recordedBy || "Admin SSCI");
      applyZebraCell(row.getCell(8), idx, "left");
    });

    const totalRowIdx = lastLedRow + 1;
    const totalRow = wsLedger.getRow(totalRowIdx);
    totalRow.height = 24;
    wsLedger.mergeCells(`A${totalRowIdx}:D${totalRowIdx}`);
    totalRow.getCell(1).value = `TOTAL TRANSAKSI (${ledCount} Entri)`;

    const totalAmtCell = totalRow.getCell(5);
    totalAmtCell.value = {
      formula: `SUM(E${firstDataRow}:E${lastLedRow})`,
      result: totalAmountIdr,
    };
    totalAmtCell.numFmt = '"Rp "#,##0';

    const totalSesCell = totalRow.getCell(6);
    totalSesCell.value = {
      formula: `SUM(F${firstDataRow}:F${lastLedRow})`,
      result: totalDeltaSessions,
    };
    totalSesCell.numFmt = "+#,##0;-#,##0;0";

    wsLedger.mergeCells(`G${totalRowIdx}:H${totalRowIdx}`);
    totalRow.getCell(7).value = "";

    for (let c = 1; c <= 8; c++) {
      const cell = totalRow.getCell(c);
      cell.font = {
        name: FONT_NAME,
        size: 10,
        bold: true,
        color: { argb: COLOR_NAVY },
      };
      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: COLOR_TOTAL_BG },
      };
      cell.border = TOTAL_BORDER;
      cell.alignment = {
        vertical: "middle",
        horizontal: c === 5 || c === 6 ? "right" : "left",
        indent: c === 1 ? 1 : 0,
      };
    }
  }

  wsLedger.views = [{ state: "frozen", xSplit: 0, ySplit: 5 }];
  wsLedger.autoFilter = {
    from: "A5",
    to: `H${Math.max(5, lastLedRow)}`,
  };
  configurePrintSetup(wsLedger);

  // ============================================================================
  // SHEET 1: RINGKASAN & KPI
  // ============================================================================
  wsSummary.columns = [
    { width: 6 },
    { width: 28 },
    { width: 22 },
    { width: 22 },
    { width: 20 },
    { width: 15 },
    { width: 17 },
    { width: 26 },
  ];
  applyBanner(
    wsSummary,
    "H",
    "SEKOLAH SATYA CATUR INDONESIA (SSCI) — RINGKASAN REKAP ABSENSI & SPP",
    subtitle
  );

  // 5 KPI Cards across Row 5 (header) and Row 6 (value)
  wsSummary.getRow(5).height = 22;
  wsSummary.getRow(6).height = 30;

  const stuSheetRef = "'Kuota SPP Siswa'";
  const ledSheetRef = "'Riwayat Top-Up SPP'";

  const kpiCards: Array<{
    mergeCols: string;
    topLeft: string;
    valCell: string;
    label: string;
    value: ExcelJS.CellValue;
    numFmt?: string;
    headerBg: string;
    valueFg: string;
  }> = [
    {
      mergeCols: "A5:B5",
      topLeft: "A5",
      valCell: "A6",
      label: "Total Siswa Terfilter",
      value:
        stuCount > 0
          ? {
              formula: `COUNTA(${stuSheetRef}!B${firstDataRow}:B${lastStuRow})`,
              result: stuCount,
            }
          : 0,
      numFmt: '#,##0" siswa"',
      headerBg: COLOR_SLATE_HEADER,
      valueFg: COLOR_NAVY,
    },
    {
      mergeCols: "C5:C5",
      topLeft: "C5",
      valCell: "C6",
      label: "Total Sisa Sesi Aktif",
      value:
        stuCount > 0
          ? {
              formula: `SUM(${stuSheetRef}!I${firstDataRow}:I${lastStuRow})`,
              result: aggRemaining,
            }
          : 0,
      numFmt: '#,##0" sesi"',
      headerBg: "FF176644",
      valueFg: "FF176644",
    },
    {
      mergeCols: "D5:D5",
      topLeft: "D5",
      valCell: "D6",
      label: "Hampir Habis (1 Sesi)",
      value:
        stuCount > 0
          ? {
              formula: `COUNTIF(${stuSheetRef}!J${firstDataRow}:J${lastStuRow},"Hampir Habis")`,
              result: kpiLowCount,
            }
          : 0,
      numFmt: '#,##0" siswa"',
      headerBg: "FFB45309",
      valueFg: "FF92400E",
    },
    {
      mergeCols: "E5:F5",
      topLeft: "E5",
      valCell: "E6",
      label: "Habis / Menunggak (<= 0)",
      value:
        stuCount > 0
          ? {
              formula: `COUNTIF(${stuSheetRef}!J${firstDataRow}:J${lastStuRow},"Habis / Menunggak")`,
              result: kpiEmptyCount,
            }
          : 0,
      numFmt: '#,##0" siswa"',
      headerBg: "FFB42318",
      valueFg: "FFB42318",
    },
    {
      mergeCols: "G5:H5",
      topLeft: "G5",
      valCell: "G6",
      label: "Total Pemasukan Tercatat",
      value:
        ledCount > 0
          ? {
              formula: `SUMIF(${ledSheetRef}!F${firstDataRow}:F${lastLedRow},">0",${ledSheetRef}!E${firstDataRow}:E${lastLedRow})`,
              result: sumRecordedIncome(input.ledger),
            }
          : 0,
      numFmt: '"Rp "#,##0',
      headerBg: "FF0E7490",
      valueFg: "FF0E7490",
    },
  ];

  // Merge spans cleanly (only when multi-col)
  wsSummary.mergeCells("A5:B5");
  wsSummary.mergeCells("A6:B6");
  wsSummary.mergeCells("E5:F5");
  wsSummary.mergeCells("E6:F6");
  wsSummary.mergeCells("G5:H5");
  wsSummary.mergeCells("G6:H6");

  for (const card of kpiCards) {
    const hCell = wsSummary.getCell(card.topLeft);
    hCell.value = card.label;
    hCell.font = {
      name: FONT_NAME,
      size: 9.5,
      bold: true,
      color: { argb: COLOR_WHITE },
    };
    hCell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: card.headerBg },
    };
    hCell.alignment = { vertical: "middle", horizontal: "center" };
    hCell.border = THIN_BORDER;

    const vCell = wsSummary.getCell(card.valCell);
    vCell.value = card.value;
    if (card.numFmt) vCell.numFmt = card.numFmt;
    vCell.font = {
      name: FONT_NAME,
      size: 13,
      bold: true,
      color: { argb: card.valueFg },
    };
    vCell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: COLOR_WHITE },
    };
    vCell.alignment = { vertical: "middle", horizontal: "center" };
    vCell.border = THIN_BORDER;
  }

  wsSummary.getRow(7).height = 12;

  // Section 1: Ringkasan Per Kelas
  wsSummary.mergeCells("A8:H8");
  wsSummary.getRow(8).height = 22;
  const sec1 = wsSummary.getCell("A8");
  sec1.value = "RINGKASAN PER KELAS";
  sec1.font = {
    name: FONT_NAME,
    size: 11,
    bold: true,
    color: { argb: COLOR_NAVY },
  };
  sec1.alignment = { vertical: "middle", horizontal: "left" };

  const clsHeaders = [
    "No",
    "Nama Kelas",
    "Level",
    "Jadwal",
    "Pelatih Pengampu",
    "Jumlah Siswa",
    "Total Sisa Sesi",
    "Siswa Perlu Top-Up (<= 1)",
  ];
  const clsHeaderRow = wsSummary.getRow(9);
  clsHeaders.forEach((h, i) => {
    clsHeaderRow.getCell(i + 1).value = h;
  });
  styleTableHeader(clsHeaderRow, 8);
  for (let c = 6; c <= 8; c++) {
    clsHeaderRow.getCell(c).alignment = {
      vertical: "middle",
      horizontal: "right",
      wrapText: true,
    };
  }

  const clsFirstRow = 10;
  const clsCount = input.classes.length;
  const clsLastRow = clsFirstRow + clsCount - 1;

  if (clsCount === 0) {
    wsSummary.mergeCells("A10:H10");
    const emptyRow = wsSummary.getRow(10);
    emptyRow.height = 22;
    const c = wsSummary.getCell("A10");
    c.value = "Belum ada kelas aktif.";
    applyZebraCell(c, 0, "center");
  } else {
    let sumClsStudents = 0;
    let sumClsRemaining = 0;
    let sumClsNeedTopUp = 0;

    input.classes.forEach((cls, idx) => {
      const r = clsFirstRow + idx;
      const row = wsSummary.getRow(r);
      row.height = 22;

      const clsStudents = input.students.filter((s) => s.classId === cls.id);
      const clsRem = clsStudents.reduce((acc, s) => {
        const sum = input.summaries[s.id];
        if (!sum) return acc;
        return (
          acc +
          ((sum.totalPurchasedSessions ?? 0) -
            (sum.usedPresentSessions ?? 0) -
            (sum.usedAbsentSessions ?? 0))
        );
      }, 0);
      const clsNeed = clsStudents.filter((s) => {
        const sum = input.summaries[s.id];
        const rem = sum
          ? (sum.totalPurchasedSessions ?? 0) -
            (sum.usedPresentSessions ?? 0) -
            (sum.usedAbsentSessions ?? 0)
          : 0;
        return rem <= 1;
      }).length;

      sumClsStudents += clsStudents.length;
      sumClsRemaining += clsRem;
      sumClsNeedTopUp += clsNeed;

      row.getCell(1).value = idx + 1;
      applyZebraCell(row.getCell(1), idx, "center");

      row.getCell(2).value = safeExcelText(cls.name);
      applyZebraCell(row.getCell(2), idx, "left", true);

      row.getCell(3).value = safeExcelText(cls.level);
      applyZebraCell(row.getCell(3), idx, "left");

      row.getCell(4).value = safeExcelText(cls.schedule);
      applyZebraCell(row.getCell(4), idx, "left");

      row.getCell(5).value = safeExcelText(cls.coachName);
      applyZebraCell(row.getCell(5), idx, "left");

      const cStu = row.getCell(6);
      cStu.value =
        stuCount > 0
          ? {
              formula: `COUNTIF(${stuSheetRef}!D${firstDataRow}:D${lastStuRow},B${r})`,
              result: clsStudents.length,
            }
          : 0;
      applyZebraCell(cStu, idx, "right");
      cStu.numFmt = "#,##0";

      const cRem = row.getCell(7);
      cRem.value =
        stuCount > 0
          ? {
              formula: `SUMIF(${stuSheetRef}!D${firstDataRow}:D${lastStuRow},B${r},${stuSheetRef}!I${firstDataRow}:I${lastStuRow})`,
              result: clsRem,
            }
          : 0;
      applyZebraCell(cRem, idx, "right", true);
      cRem.numFmt = "#,##0";

      const cNeed = row.getCell(8);
      cNeed.value =
        stuCount > 0
          ? {
              formula: `COUNTIFS(${stuSheetRef}!D${firstDataRow}:D${lastStuRow},B${r},${stuSheetRef}!I${firstDataRow}:I${lastStuRow},"<=1")`,
              result: clsNeed,
            }
          : 0;
      applyZebraCell(cNeed, idx, "right", clsNeed > 0);
      if (clsNeed > 0) {
        cNeed.font = {
          name: FONT_NAME,
          size: 10,
          bold: true,
          color: { argb: "FFB42318" },
        };
      }
      cNeed.numFmt = "#,##0";
    });

    const clsTotalRowIdx = clsLastRow + 1;
    const clsTotalRow = wsSummary.getRow(clsTotalRowIdx);
    clsTotalRow.height = 24;
    wsSummary.mergeCells(`A${clsTotalRowIdx}:E${clsTotalRowIdx}`);
    clsTotalRow.getCell(1).value = `TOTAL (${clsCount} Kelas)`;

    const cTotStu = clsTotalRow.getCell(6);
    cTotStu.value = {
      formula: `SUM(F${clsFirstRow}:F${clsLastRow})`,
      result: sumClsStudents,
    };
    cTotStu.numFmt = "#,##0";

    const cTotRem = clsTotalRow.getCell(7);
    cTotRem.value = {
      formula: `SUM(G${clsFirstRow}:G${clsLastRow})`,
      result: sumClsRemaining,
    };
    cTotRem.numFmt = "#,##0";

    const cTotNeed = clsTotalRow.getCell(8);
    cTotNeed.value = {
      formula: `SUM(H${clsFirstRow}:H${clsLastRow})`,
      result: sumClsNeedTopUp,
    };
    cTotNeed.numFmt = "#,##0";

    for (let c = 1; c <= 8; c++) {
      const cell = clsTotalRow.getCell(c);
      cell.font = {
        name: FONT_NAME,
        size: 10,
        bold: true,
        color: { argb: COLOR_NAVY },
      };
      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: COLOR_TOTAL_BG },
      };
      cell.border = TOTAL_BORDER;
      cell.alignment = {
        vertical: "middle",
        horizontal: c >= 6 ? "right" : "left",
        indent: c === 1 ? 1 : 0,
      };
    }
  }

  // Section 2: Rekap Pengajar (Internal Admin & Owner)
  const instStartRow = Math.max(12, clsLastRow + 3);
  wsSummary.getRow(instStartRow - 1).height = 12;

  wsSummary.mergeCells(`A${instStartRow}:H${instStartRow}`);
  wsSummary.getRow(instStartRow).height = 22;
  const sec2 = wsSummary.getCell(`A${instStartRow}`);
  sec2.value = "REKAP PENGAJAR (KHUSUS INTERNAL ADMIN & OWNER)";
  sec2.font = {
    name: FONT_NAME,
    size: 11,
    bold: true,
    color: { argb: COLOR_NAVY },
  };
  sec2.alignment = { vertical: "middle", horizontal: "left" };

  const instHeaderRowIdx = instStartRow + 1;
  const instHeaderRow = wsSummary.getRow(instHeaderRowIdx);
  wsSummary.mergeCells(`E${instHeaderRowIdx}:H${instHeaderRowIdx}`);
  instHeaderRow.getCell(1).value = "No";
  instHeaderRow.getCell(2).value = "Nama Pengajar";
  instHeaderRow.getCell(3).value = "Sesi Mengajar Aktif";
  instHeaderRow.getCell(4).value = "Sesi Diliburkan";
  instHeaderRow.getCell(5).value = "Tanggal Tercatat";
  styleTableHeader(instHeaderRow, 8);
  instHeaderRow.getCell(3).alignment = { vertical: "middle", horizontal: "right" };
  instHeaderRow.getCell(4).alignment = { vertical: "middle", horizontal: "right" };

  if (input.instructorSummaries.length === 0) {
    const r = instHeaderRowIdx + 1;
    wsSummary.mergeCells(`A${r}:H${r}`);
    const emptyRow = wsSummary.getRow(r);
    emptyRow.height = 22;
    const c = wsSummary.getCell(`A${r}`);
    c.value = "Belum ada sesi pengajar tercatat pada rentang tanggal ini.";
    applyZebraCell(c, 0, "center");
  } else {
    input.instructorSummaries.forEach((inst, idx) => {
      const r = instHeaderRowIdx + 1 + idx;
      const row = wsSummary.getRow(r);
      row.height = 22;
      wsSummary.mergeCells(`E${r}:H${r}`);

      row.getCell(1).value = idx + 1;
      applyZebraCell(row.getCell(1), idx, "center");

      row.getCell(2).value = safeExcelText(inst.instructorName);
      applyZebraCell(row.getCell(2), idx, "left", true);

      const cActive = row.getCell(3);
      cActive.value = inst.activeSessions;
      applyZebraCell(cActive, idx, "right", true);
      cActive.numFmt = '#,##0" sesi"';

      const cHol = row.getCell(4);
      cHol.value = inst.holidaySessions;
      applyZebraCell(cHol, idx, "right");
      cHol.numFmt = '#,##0" sesi"';

      row.getCell(5).value = safeExcelText(
        inst.dates.slice(0, 12).join(", ") || "-"
      );
      for (let col = 5; col <= 8; col++) {
        applyZebraCell(row.getCell(col), idx, "left");
      }
    });
  }

  configurePrintSetup(wsSummary);

  const raw = await wb.xlsx.writeBuffer();
  return Buffer.isBuffer(raw) ? raw : Buffer.from(raw);
}
