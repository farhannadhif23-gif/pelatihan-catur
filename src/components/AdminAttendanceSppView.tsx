"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CalendarCheck2,
  CalendarOff,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileSpreadsheet,
  Lock,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  UserCheck,
  Wallet,
} from "lucide-react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Button } from "@/components/ui/Button";
import { formatTanggalId } from "@/lib/format-tanggal";
import type { SessionUser } from "@/lib/auth";
import { randomId, sanitizeCsvCell, todayWibIso } from "@/lib/security";
import { paginateRows, pageCount, SEARCH_DEBOUNCE_MS } from "@/lib/table-page";
import { useSsci } from "@/lib/store";
import {
  ATTENDANCE_STATUS_META,
  type AttendanceRecord,
  type AttendanceStatus,
  type InstructorSessionSummary,
  type SppLedgerEntry,
  type StudentSppSummary,
} from "@/types/ssci";

interface AdminAttendanceSppViewProps {
  sessionUser: SessionUser;
}

type SubMode = "daily" | "owner_recap";
type QuotaFilter = "all" | "low_or_empty" | "empty_or_arrears";

const STATUS_ORDER: AttendanceStatus[] = ["present", "excused", "absent", "holiday"];

function sppBadgeStyle(summary?: StudentSppSummary) {
  const rem = summary?.remainingSessions ?? 0;
  if (rem < 0) {
    return {
      cls: "border-[var(--illust-fda29b)] bg-ssci-danger-soft text-ssci-danger",
      label: `Menunggak ${Math.abs(rem)} sesi`,
    };
  }
  if (rem === 0) {
    return {
      cls: "border-ssci-danger-border bg-ssci-danger-soft text-ssci-danger",
      label: "Habis (0 sesi)",
    };
  }
  if (rem === 1) {
    return {
      cls: "border-amber-300 bg-amber-50 text-amber-900",
      label: "Sisa 1 sesi",
    };
  }
  return {
    cls: "border-ssci-success-border bg-ssci-success-soft text-ssci-success",
    label: `Sisa ${rem} sesi`,
  };
}

function isClassScheduledOnDate(schedule: string, isoDate: string): boolean {
  const dt = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(dt.getTime())) return false;
  const day = dt.getUTCDay(); // 0=Minggu, 6=Sabtu
  const lower = schedule.toLowerCase();
  if (day === 6 && lower.includes("sabtu")) return true;
  if (day === 0 && lower.includes("minggu")) return true;
  return false;
}

export function AdminAttendanceSppView({
  sessionUser,
}: AdminAttendanceSppViewProps) {
  const { classes, coaches, students, addAuditLog } = useSsci();

  const [subMode, setSubMode] = useState<SubMode>("daily");
  const [selectedClassId, setSelectedClassId] = useState<string>(
    classes[0]?.id ?? ""
  );
  const [sessionDate, setSessionDate] = useState<string>(() => todayWibIso());

  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [instructorSummaries, setInstructorSummaries] = useState<
    InstructorSessionSummary[]
  >([]);
  const [summaries, setSummaries] = useState<Record<string, StudentSppSummary>>(
    {}
  );
  const [ledger, setLedger] = useState<SppLedgerEntry[]>([]);
  const [ledgerStudentId, setLedgerStudentId] = useState("");
  const [ledgerPage, setLedgerPage] = useState(1);
  const [ledgerHasMore, setLedgerHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Draft input state for selected class + date
  const [instructorName, setInstructorName] = useState<string>(
    classes[0]?.coachName ?? sessionUser.name
  );
  const [draftStatuses, setDraftStatuses] = useState<
    Record<string, AttendanceStatus>
  >({});
  const [draftNotes, setDraftNotes] = useState<Record<string, string>>({});
  const [holidayReason, setHolidayReason] = useState("Libur Kelas");
  const [showHolidayBar, setShowHolidayBar] = useState(false);

  // Inline custom top-up popover state
  const [customTopUpFor, setCustomTopUpFor] = useState<string | null>(null);
  const [customDelta, setCustomDelta] = useState("4");
  const [customAmountIdr, setCustomAmountIdr] = useState("");
  const [customNote, setCustomNote] = useState("Penambahan kuota SPP");
  const [busyStudentId, setBusyStudentId] = useState<string | null>(null);
  const [copiedWaId, setCopiedWaId] = useState<string | null>(null);
  const [exportingExcel, setExportingExcel] = useState(false);

  // Daily search & quota filter
  const [dailySearch, setDailySearch] = useState("");
  const [debouncedDailySearch, setDebouncedDailySearch] = useState("");
  const [dailyPage, setDailyPage] = useState(1);
  const [dailyQuotaFilter, setDailyQuotaFilter] = useState<QuotaFilter>("all");

  // Owner recap filters
  const [recapSearch, setRecapSearch] = useState("");
  const [debouncedRecapSearch, setDebouncedRecapSearch] = useState("");
  const [recapPage, setRecapPage] = useState(1);
  const [quotaFilter, setQuotaFilter] = useState<QuotaFilter>("all");
  const [recapClassFilter, setRecapClassFilter] = useState<string>("all");
  const [fromDate, setFromDate] = useState<string>(() => {
    const today = todayWibIso();
    return `${today.slice(0, 7)}-01`;
  });
  const [toDate, setToDate] = useState<string>(() => todayWibIso());

  const [toast, setToast] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );
  const [confirmState, setConfirmState] = useState<{
    title: string;
    description: string;
    confirmLabel: string;
    tone?: "danger" | "primary";
    onConfirm: () => void | Promise<void>;
  } | null>(null);

  const selectedClass = useMemo(
    () => classes.find((c) => c.id === selectedClassId) ?? classes[0],
    [classes, selectedClassId]
  );

  const classStudents = useMemo(
    () => students.filter((s) => s.classId === selectedClassId),
    [students, selectedClassId]
  );

  const dailyStats = useMemo(() => {
    let present = 0;
    let absent = 0;
    let excused = 0;
    let holiday = 0;
    let lowOrEmpty = 0;
    let empty = 0;

    for (const stu of classStudents) {
      const st = draftStatuses[stu.id] ?? "present";
      if (st === "present") present++;
      else if (st === "absent") absent++;
      else if (st === "excused") excused++;
      else if (st === "holiday") holiday++;

      const rem = summaries[stu.id]?.remainingSessions ?? 0;
      if (rem <= 1) lowOrEmpty++;
      if (rem <= 0) empty++;
    }

    return { present, absent, excused, holiday, lowOrEmpty, empty };
  }, [classStudents, draftStatuses, summaries]);

  useEffect(() => {
    const id = window.setTimeout(() => setDebouncedDailySearch(dailySearch), SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(id);
  }, [dailySearch]);

  useEffect(() => {
    const id = window.setTimeout(() => setDebouncedRecapSearch(recapSearch), SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(id);
  }, [recapSearch]);

  const filteredDailyStudents = useMemo(() => {
    const q = debouncedDailySearch.trim().toLowerCase();
    return classStudents.filter((stu) => {
      const rem = summaries[stu.id]?.remainingSessions ?? 0;
      if (dailyQuotaFilter === "low_or_empty" && rem > 1) return false;
      if (dailyQuotaFilter === "empty_or_arrears" && rem > 0) return false;
      if (!q) return true;
      return (
        stu.name.toLowerCase().includes(q) ||
        stu.username.toLowerCase().includes(q)
      );
    });
  }, [classStudents, dailyQuotaFilter, debouncedDailySearch, summaries]);

  const pagedDailyStudents = useMemo(
    () => paginateRows(filteredDailyStudents, dailyPage),
    [filteredDailyStudents, dailyPage]
  );

  useEffect(() => {
    setDailyPage(1);
  }, [debouncedDailySearch, dailyQuotaFilter, selectedClassId]);

  const fetchAttendanceData = useCallback(async () => {
    const attParams = new URLSearchParams();
    if (subMode === "owner_recap") {
      if (fromDate) attParams.set("from", fromDate);
      if (toDate) attParams.set("to", toDate);
      if (recapClassFilter !== "all") attParams.set("classId", recapClassFilter);
    } else if (sessionDate) {
      attParams.set("from", sessionDate);
      attParams.set("to", sessionDate);
      if (selectedClassId) attParams.set("classId", selectedClassId);
    }

    const attRes = await fetch(`/api/attendance?${attParams.toString()}`, {
      cache: "no-store",
    });
    if (!attRes.ok) return;
    const data = (await attRes.json()) as {
      records?: AttendanceRecord[];
      instructorSummaries?: InstructorSessionSummary[];
      summaries?: Record<string, StudentSppSummary>;
    };
    setRecords(data.records ?? []);
    setInstructorSummaries(data.instructorSummaries ?? []);
    if (data.summaries) setSummaries(data.summaries);
  }, [fromDate, recapClassFilter, selectedClassId, sessionDate, subMode, toDate]);

  const fetchSppData = useCallback(async () => {
    const params = new URLSearchParams({ page: String(ledgerPage) });
    if (ledgerStudentId) params.set("studentId", ledgerStudentId);
    const url = `/api/spp?${params}`;
    const sppRes = await fetch(url, { cache: "no-store" });
    if (!sppRes.ok) return;
    const sppData = (await sppRes.json()) as {
      summaries?: Record<string, StudentSppSummary>;
      ledger?: SppLedgerEntry[];
      ledgerHasMore?: boolean;
    };
    if (sppData.summaries) setSummaries(sppData.summaries);
    setLedger(sppData.ledger ?? []);
    setLedgerHasMore(sppData.ledgerHasMore ?? false);
  }, [ledgerStudentId, ledgerPage]);

  // Mutations refetch only the collection they changed, so one click means one request.
  const fetchAllData = useCallback(async () => {
    setLoading(true);
    try {
      await Promise.all([fetchAttendanceData(), fetchSppData()]);
    } finally {
      setLoading(false);
    }
  }, [fetchAttendanceData, fetchSppData]);

  useEffect(() => {
    void fetchAllData();
  }, [fetchAllData]);

  // Hydrate draft form whenever class, date, or loaded records change
  useEffect(() => {
    const existingForSession = records.filter(
      (r) =>
        r.classId === selectedClassId &&
        r.sessionDate === sessionDate &&
        !r.voidedAt
    );
    const nextStatuses: Record<string, AttendanceStatus> = {};
    const nextNotes: Record<string, string> = {};

    for (const stu of classStudents) {
      const found = existingForSession.find((r) => r.studentId === stu.id);
      nextStatuses[stu.id] = found?.status ?? "present";
      nextNotes[stu.id] = found?.note ?? "";
    }
    setDraftStatuses(nextStatuses);
    setDraftNotes(nextNotes);

    if (existingForSession.length > 0 && existingForSession[0].instructorName) {
      setInstructorName(existingForSession[0].instructorName);
    } else if (selectedClass) {
      setInstructorName(selectedClass.coachName || sessionUser.name);
    }
  }, [
    classStudents,
    records,
    selectedClass,
    selectedClassId,
    sessionDate,
    sessionUser.name,
  ]);

  const savedSessionCount = useMemo(
    () =>
      records.filter(
        (r) =>
          r.classId === selectedClassId &&
          r.sessionDate === sessionDate &&
          !r.voidedAt
      ).length,
    [records, selectedClassId, sessionDate]
  );

  const instructorSuggestions = useMemo(() => {
    const set = new Set<string>();
    if (selectedClass?.coachName) set.add(selectedClass.coachName);
    for (const c of coaches) {
      if (c.name.trim()) set.add(c.name.trim());
    }
    if (sessionUser.name) set.add(sessionUser.name);
    for (const r of records) {
      if (r.instructorName && r.instructorName !== "Libur Kelas") {
        set.add(r.instructorName);
      }
    }
    return Array.from(set).slice(0, 8);
  }, [records, selectedClass, coaches, sessionUser.name]);

  function markAllDraft(status: AttendanceStatus, overrideNote?: string) {
    const nextStatuses: Record<string, AttendanceStatus> = {};
    const nextNotes: Record<string, string> = { ...draftNotes };
    for (const stu of classStudents) {
      nextStatuses[stu.id] = status;
      if (overrideNote !== undefined) {
        nextNotes[stu.id] = overrideNote;
      }
    }
    setDraftStatuses(nextStatuses);
    if (overrideNote !== undefined) {
      setDraftNotes(nextNotes);
    }
  }

  async function saveAttendanceBatch(
    overrideStatuses?: Record<string, AttendanceStatus>,
    overrideNotes?: Record<string, string>,
    overrideInstructor?: string
  ) {
    if (!selectedClassId || classStudents.length === 0) return;
    const statusesToSave = overrideStatuses ?? draftStatuses;
    const notesToSave = overrideNotes ?? draftNotes;
    const allHoliday = classStudents.every(
      (stu) => (statusesToSave[stu.id] ?? "present") === "holiday"
    );
    const chosenInstructor = (overrideInstructor ?? instructorName).trim();

    if (!chosenInstructor && !allHoliday) {
      setToast({
        type: "err",
        text: "Isi nama Pengajar Hari Ini terlebih dahulu (khusus Admin & Owner).",
      });
      return;
    }

    setSaving(true);
    setToast(null);
    try {
      const res = await fetch("/api/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          classId: selectedClassId,
          sessionDate,
          instructorName: allHoliday ? "" : chosenInstructor,
          entries: classStudents.map((stu) => ({
            studentId: stu.id,
            status: statusesToSave[stu.id] ?? "present",
            note: notesToSave[stu.id] ?? "",
          })),
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        summaries?: Record<string, StudentSppSummary>;
      };

      if (!res.ok || !data.ok) {
        setToast({
          type: "err",
          text: data.error ?? "Gagal menyimpan daftar hadir.",
        });
        return;
      }

      if (data.summaries) setSummaries(data.summaries);
      await fetchAttendanceData();

      const counts = { present: 0, excused: 0, absent: 0, holiday: 0 };
      for (const stu of classStudents) {
        const st = statusesToSave[stu.id] ?? "present";
        counts[st] += 1;
      }
      const clsName = selectedClass?.name ?? selectedClassId;
      const summaryText = allHoliday
        ? `Kelas ${clsName} tanggal ${sessionDate} diliburkan — SPP seluruh siswa tetap utuh.`
        : `Tersimpan (${clsName}, ${sessionDate}): ${counts.present} Hadir (-1 SPP), ${counts.absent} Alpa (-1 SPP), ${counts.excused} Izin (0), ${counts.holiday} Libur (0).`;

      setToast({ type: "ok", text: summaryText });
      addAuditLog(
        sessionUser.name,
        allHoliday ? "Liburkan Kelas" : "Simpan Absensi",
        `${clsName} (${sessionDate}) · Pengajar: ${chosenInstructor || "Libur"} — H:${counts.present}, I:${counts.excused}, A:${counts.absent}, L:${counts.holiday}.`
      );
      setShowHolidayBar(false);
    } catch {
      setToast({
        type: "err",
        text: "Koneksi server terganggu saat menyimpan daftar hadir.",
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleQuickHolidaySave() {
    const cleanReason = holidayReason.trim() || "Libur Kelas";
    const nextStatuses: Record<string, AttendanceStatus> = {};
    const nextNotes: Record<string, string> = {};
    for (const stu of classStudents) {
      nextStatuses[stu.id] = "holiday";
      nextNotes[stu.id] = cleanReason;
    }
    setDraftStatuses(nextStatuses);
    setDraftNotes(nextNotes);
    await saveAttendanceBatch(nextStatuses, nextNotes, "");
  }

  async function handleTopUpSpp(
    studentId: string,
    deltaSessions: number,
    amountIdr?: number | null,
    note?: string
  ) {
    if (
      !Number.isInteger(deltaSessions) || deltaSessions === 0 ||
      deltaSessions < -50 || deltaSessions > 100 ||
      (amountIdr != null &&
        (!Number.isInteger(amountIdr) || amountIdr < 0 || amountIdr > 100_000_000))
    ) {
      setToast({ type: "err", text: "Isi jumlah sesi dan nominal yang valid sebelum menyimpan." });
      return;
    }
    setBusyStudentId(studentId);
    setToast(null);
    try {
      const res = await fetch("/api/spp", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": randomId() },
        body: JSON.stringify({
          action: "topup",
          studentId,
          deltaSessions,
          amountIdr: amountIdr ?? null,
          paymentDate: todayWibIso(),
          note: note?.trim() || (deltaSessions > 0
            ? `Penambahan kuota +${deltaSessions} sesi`
            : `Koreksi ${deltaSessions} sesi`),
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        summaries?: Record<string, StudentSppSummary>;
      };
      if (!res.ok || !data.ok) {
        setToast({ type: "err", text: data.error ?? "Gagal menambah kuota SPP." });
        return;
      }
      if (data.summaries) setSummaries(data.summaries);
      await fetchSppData();
      const stu = students.find((s) => s.id === studentId);
      const nextRem = data.summaries?.[studentId]?.remainingSessions ?? 0;
      setToast({
        type: "ok",
        text: `Berhasil tambah ${deltaSessions > 0 ? `+${deltaSessions}` : deltaSessions} sesi SPP untuk ${stu?.name ?? studentId}. Sisa kuota sekarang: ${nextRem} sesi.`,
      });
      addAuditLog(
        sessionUser.name,
        "Top-Up SPP",
        `${stu?.name ?? studentId} (${deltaSessions > 0 ? `+${deltaSessions}` : deltaSessions} sesi, sisa ${nextRem}).`
      );
      setCustomTopUpFor(null);
    } catch {
      setToast({
        type: "err",
        text: "Koneksi gagal. Periksa riwayat transaksi sebelum mencoba lagi agar kuota tidak tercatat dua kali.",
      });
    } finally {
      setBusyStudentId(null);
    }
  }

  async function handleBulkClassTopUp(
    deltaSessions: number,
    overrideClassId?: string
  ) {
    const targetClassId = overrideClassId ?? selectedClassId;
    const targetStudents = students.filter((s) => s.classId === targetClassId);
    const targetClass = classes.find((c) => c.id === targetClassId);
    const ids = targetStudents.map((s) => s.id);
    if (ids.length === 0) return;
    setSaving(true);
    try {
      const res = await fetch("/api/spp", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": randomId() },
        body: JSON.stringify({
          action: "bulk_topup",
          studentIds: ids,
          deltaSessions,
          paymentDate: todayWibIso(),
          note: `Paket +${deltaSessions} Sesi (${targetClass?.name ?? targetClassId})`,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        summaries?: Record<string, StudentSppSummary>;
      };
      if (!res.ok || !data.ok) {
        setToast({ type: "err", text: data.error ?? "Gagal top-up massal kelas." });
        return;
      }
      if (data.summaries) setSummaries(data.summaries);
      await fetchSppData();
      setToast({
        type: "ok",
        text: `Berhasil menambahkan +${deltaSessions} sesi SPP untuk seluruh ${ids.length} siswa di ${targetClass?.name ?? "kelas ini"}.`,
      });
      addAuditLog(
        sessionUser.name,
        "Top-Up SPP Massal",
        `+${deltaSessions} sesi untuk ${ids.length} siswa di ${targetClass?.name ?? targetClassId}.`
      );
    } catch {
      setToast({
        type: "err",
        text: "Koneksi gagal. Periksa riwayat sebelum mengulang top-up massal agar kuota tidak tercatat dua kali.",
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteLedgerEntry(entry: SppLedgerEntry) {
    const res = await fetch(`/api/spp?id=${encodeURIComponent(entry.id)}`, {
      method: "DELETE",
    });
    const data = (await res.json()) as {
      ok?: boolean;
      error?: string;
      summaries?: Record<string, StudentSppSummary>;
    };
    if (!res.ok || !data.ok) {
      setToast({ type: "err", text: data.error ?? "Gagal membatalkan transaksi." });
      return;
    }
    if (data.summaries) setSummaries(data.summaries);
    await fetchSppData();
    setToast({ type: "ok", text: "Transaksi top-up SPP dibatalkan." });
    addAuditLog(
      sessionUser.name,
      "Batalkan Top-Up SPP",
      `Menghapus entri ${entry.id} (${entry.deltaSessions} sesi).`
    );
  }

  async function handleRestoreSessionAttendance() {
    const res = await fetch("/api/attendance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "restore",
        classId: selectedClassId,
        sessionDate,
      }),
    });
    const data = (await res.json()) as {
      ok?: boolean;
      summaries?: Record<string, StudentSppSummary>;
    };
    if (!res.ok || !data.ok) {
      setToast({ type: "err", text: "Gagal memulihkan sesi absensi." });
      return;
    }
    if (data.summaries) setSummaries(data.summaries);
    await fetchAttendanceData();
    setToast({ type: "ok", text: "Sesi absensi dipulihkan." });
  }

  async function handleRestoreLedgerEntry(entry: SppLedgerEntry) {
    const res = await fetch("/api/spp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "restore", id: entry.id }),
    });
    const data = (await res.json()) as {
      ok?: boolean;
      error?: string;
      summaries?: Record<string, StudentSppSummary>;
    };
    if (!res.ok || !data.ok) {
      setToast({ type: "err", text: data.error ?? "Gagal memulihkan transaksi." });
      return;
    }
    if (data.summaries) setSummaries(data.summaries);
    await fetchSppData();
    setToast({ type: "ok", text: "Transaksi SPP dipulihkan." });
  }

  async function handleDeleteSessionAttendance() {
    const res = await fetch(
      `/api/attendance?classId=${encodeURIComponent(
        selectedClassId
      )}&sessionDate=${encodeURIComponent(sessionDate)}`,
      { method: "DELETE" }
    );
    const data = (await res.json()) as {
      ok?: boolean;
      deletedCount?: number;
      summaries?: Record<string, StudentSppSummary>;
    };
    if (!res.ok || !data.ok) {
      setToast({ type: "err", text: "Gagal menghapus sesi absensi." });
      return;
    }
    if (data.summaries) setSummaries(data.summaries);
    await fetchAttendanceData();
    setToast({
      type: "ok",
      text: `Sesi absensi ${selectedClass?.name ?? ""} (${sessionDate}) dihapus (${data.deletedCount ?? 0} catatan).`,
    });
    addAuditLog(
      sessionUser.name,
      "Hapus Sesi Absensi",
      `${selectedClass?.name ?? selectedClassId} tanggal ${sessionDate}.`
    );
  }

  async function handleCopyParentWa(studentId: string) {
    const stu = students.find((s) => s.id === studentId);
    if (!stu) return;
    const sum = summaries[studentId];
    const draftSt = draftStatuses[studentId] ?? "present";
    const statusText = ATTENDANCE_STATUS_META[draftSt].badgeText;
    const remaining = sum?.remainingSessions ?? 0;

    let reportUrl = "";
    try {
      const res = await fetch("/api/reports/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ studentId }),
      });
      if (res.ok) {
        const d = (await res.json()) as { path: string };
        reportUrl =
          typeof window !== "undefined"
            ? `${window.location.origin}${d.path}`
            : d.path;
      }
    } catch {
      // ignore token generation fallback
    }

    // Strictly NEVER include instructorName in parent WhatsApp message
    const firstName = stu.name.split(" ")[0];
    const message = [
      `Halo Ayah/Bunda ${firstName}, berikut info kelas online SSCI (${sessionDate}):`,
      `• Kelas: ${selectedClass?.name ?? "SSCI"}`,
      `• Status hari ini: ${statusText}`,
      `• Sisa jatah SPP saat ini: ${remaining} pertemuan`,
      reportUrl ? `• Cek Rapor & Riwayat SPP anak: ${reportUrl}` : "",
    ]
      .filter(Boolean)
      .join("\n");

    await navigator.clipboard?.writeText(message).catch(() => {});
    setCopiedWaId(studentId);
    setTimeout(() => setCopiedWaId(null), 2500);
  }

  function exportAttendanceAndSppCsv() {
    const header =
      "Nama_Siswa,Username,Kelas,Total_TopUp,Hadir,Alpa,Izin,Libur,Sisa_SPP,Status_Kuota";
    const studentRows = students.map((stu) => {
      const cls = classes.find((c) => c.id === stu.classId);
      const sum = summaries[stu.id];
      return [
        stu.name,
        stu.username,
        cls?.name ?? stu.classId,
        sum?.totalPurchasedSessions ?? 0,
        sum?.usedPresentSessions ?? 0,
        sum?.usedAbsentSessions ?? 0,
        sum?.excusedSessions ?? 0,
        sum?.holidaySessions ?? 0,
        sum?.remainingSessions ?? 0,
        sum?.quotaState ?? "empty",
      ]
        .map(sanitizeCsvCell)
        .join(",");
    });

    const sessionHeader =
      "\n\nTanggal,Kelas,Nama_Siswa,Status,Potongan_SPP,Pengajar_Internal,Catatan";
    const sessionRows = records.filter((r) => !r.voidedAt).map((r) => {
      const stu = students.find((s) => s.id === r.studentId);
      const cls = classes.find((c) => c.id === r.classId);
      return [
        r.sessionDate,
        cls?.name ?? r.classId,
        stu?.name ?? r.studentId,
        ATTENDANCE_STATUS_META[r.status]?.label ?? r.status,
        r.sppDeducted === 1 ? -1 : 0,
        r.instructorName,
        r.note,
      ]
        .map(sanitizeCsvCell)
        .join(",");
    });

    const csv = [header, ...studentRows, sessionHeader, ...sessionRows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ssci-absensi-spp-${todayWibIso()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleExportExcel() {
    setExportingExcel(true);
    try {
      const params = new URLSearchParams();
      if (subMode === "owner_recap") {
        if (fromDate) params.set("from", fromDate);
        if (toDate) params.set("to", toDate);
        if (recapClassFilter !== "all") params.set("classId", recapClassFilter);
        if (quotaFilter !== "all") params.set("quota", quotaFilter);
      }
      const query = params.toString();
      const res = await fetch(
        `/api/spp/export-excel${query ? `?${query}` : ""}`,
        { cache: "no-store" }
      );
      if (!res.ok) {
        let errMsg = "Gagal mengekspor file Excel.";
        try {
          const d = (await res.json()) as { error?: string };
          if (d.error) errMsg = d.error;
        } catch {
          // ignore non-json error body
        }
        setToast({ type: "err", text: errMsg });
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `Rekap_Absensi_SPP_SSCI_${todayWibIso()}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
      setToast({
        type: "ok",
        text: "Rekap Excel (.xlsx) berhasil diunduh.",
      });
      addAuditLog(
        sessionUser.name,
        "Export Excel SPP",
        subMode === "owner_recap"
          ? `Unduh Excel (${fromDate} s/d ${toDate}, kelas: ${recapClassFilter}, kuota: ${quotaFilter}).`
          : `Unduh Excel rekap seluruh siswa (${todayWibIso()}).`
      );
    } catch {
      setToast({
        type: "err",
        text: "Terjadi kendala saat mengunduh rekap Excel (.xlsx).",
      });
    } finally {
      setExportingExcel(false);
    }
  }

  const filteredRecapStudents = useMemo(() => {
    const q = debouncedRecapSearch.trim().toLowerCase();
    return students.filter((stu) => {
      if (recapClassFilter !== "all" && stu.classId !== recapClassFilter) {
        return false;
      }
      const rem = summaries[stu.id]?.remainingSessions ?? 0;
      if (quotaFilter === "low_or_empty" && rem > 1) return false;
      if (quotaFilter === "empty_or_arrears" && rem > 0) return false;
      if (!q) return true;
      return (
        stu.name.toLowerCase().includes(q) ||
        stu.username.toLowerCase().includes(q)
      );
    });
  }, [quotaFilter, recapClassFilter, debouncedRecapSearch, students, summaries]);

  const pagedRecapStudents = useMemo(
    () => paginateRows(filteredRecapStudents, recapPage),
    [filteredRecapStudents, recapPage]
  );

  useEffect(() => {
    setRecapPage(1);
  }, [debouncedRecapSearch, quotaFilter, recapClassFilter]);

  const ownerKpi = useMemo(() => {
    let lowCount = 0;
    let emptyCount = 0;
    let totalRemaining = 0;
    for (const s of students) {
      const rem = summaries[s.id]?.remainingSessions ?? 0;
      totalRemaining += rem;
      if (rem === 1) lowCount++;
      if (rem <= 0) emptyCount++;
    }
    const todayIso = todayWibIso();
    const todayPresent = records.filter(
      (r) => r.sessionDate === todayIso && r.status === "present" && !r.voidedAt
    ).length;
    return { lowCount, emptyCount, totalRemaining, todayPresent };
  }, [records, students, summaries]);

  return (
    <div className="space-y-5">
      {/* Header & Sub-Mode Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-ssci-border bg-white p-4">
        <div>
          <h2 className="font-display text-lg font-bold text-ssci-ink">
            Daftar Hadir Kelas Online &amp; Kuota SPP
          </h2>
          <p className="mt-0.5 text-xs text-ssci-muted">
            <strong>Hadir</strong> &amp; <strong>Alpa</strong> otomatis memotong{" "}
            <strong>-1 SPP</strong> · <strong>Izin</strong> &amp;{" "}
            <strong>Libur</strong> tidak memotong SPP (<strong>utuh</strong>).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-md border border-ssci-border-strong bg-ssci-canvas p-0.5">
            <button
              type="button"
              onClick={() => setSubMode("daily")}
              className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-semibold transition-colors ${
                subMode === "daily"
                  ? "bg-ssci-rose text-white"
                  : "text-ssci-muted hover:text-ssci-ink"
              }`}
            >
              <CalendarCheck2 className="h-3.5 w-3.5" />
              Absensi &amp; Top-Up Cepat
            </button>
            <button
              type="button"
              onClick={() => setSubMode("owner_recap")}
              className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-semibold transition-colors ${
                subMode === "owner_recap"
                  ? "bg-ssci-rose text-white"
                  : "text-ssci-muted hover:text-ssci-ink"
              }`}
            >
              <Wallet className="h-3.5 w-3.5" />
              Rekap Owner &amp; Pengajar
            </button>
          </div>

          <button
            type="button"
            onClick={() => void handleExportExcel()}
            disabled={exportingExcel}
            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-md bg-ssci-success px-3 py-1.5 text-xs font-semibold text-white hover:bg-ssci-success disabled:opacity-50"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            {exportingExcel ? "Membuat Excel..." : "Export Excel (.xlsx)"}
          </button>

          <button
            type="button"
            onClick={() => void fetchAllData()}
            disabled={loading}
            className="inline-flex min-h-[34px] items-center gap-1 rounded-md border border-ssci-border-strong bg-white px-3 py-1.5 text-xs font-semibold text-ssci-ink hover:bg-ssci-subtle-bg disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Segarkan
          </button>
        </div>
      </div>

      {toast && (
        <div
          role={toast.type === "ok" ? "status" : "alert"}
          className={`flex items-center gap-2 rounded-lg border px-4 py-3 text-xs font-semibold ${
            toast.type === "ok"
              ? "border-ssci-success-border bg-ssci-success-soft text-ssci-success"
              : "border-ssci-danger-border bg-ssci-danger-soft text-ssci-danger"
          }`}
        >
          {toast.type === "ok" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertTriangle className="h-4 w-4 shrink-0" />
          )}
          <span>{toast.text}</span>
        </div>
      )}

      {/* SUB-MODE 1: DAILY INPUT + INLINE SPP TOP-UP */}
      {subMode === "daily" && (
        <div className="space-y-4">
          {/* Class selector pills */}
          <div className="rounded-xl border border-ssci-border bg-white p-4 space-y-4">
            <div className="flex flex-wrap gap-1.5">
              {classes.map((cls) => {
                const count = students.filter((s) => s.classId === cls.id).length;
                const scheduledToday = isClassScheduledOnDate(cls.schedule, sessionDate);
                return (
                  <button
                    key={cls.id}
                    type="button"
                    onClick={() => setSelectedClassId(cls.id)}
                    className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-2 text-xs font-semibold transition-colors ${
                      selectedClassId === cls.id
                        ? "border-ssci-rose bg-ssci-rose text-white"
                        : "border-ssci-border-strong bg-white text-ssci-ink hover:bg-ssci-subtle-bg"
                    }`}
                  >
                    <span>
                      {cls.name} ({count})
                    </span>
                    {scheduledToday && (
                      <span
                        className={`rounded px-1.5 py-0.5 text-xs font-bold ${
                          selectedClassId === cls.id
                            ? "bg-white text-[var(--illust-8c2933)]"
                            : "bg-emerald-50 text-emerald-800"
                        }`}
                      >
                        Jadwal Hari Ini
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Session Date + Internal Instructor */}
            <div className="grid gap-4 border-t border-ssci-border pt-4 md:grid-cols-[minmax(260px,290px)_minmax(0,1fr)]">
              <div className="min-w-0">
                <label
                  htmlFor="att-session-date"
                  className="mb-1 block text-xs font-semibold text-ssci-ink"
                >
                  Tanggal Kelas (WIB)
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    id="att-session-date"
                    type="date"
                    value={sessionDate}
                    onChange={(e) => setSessionDate(e.target.value)}
                    className="min-w-0 flex-1 rounded-md border border-ssci-border-strong bg-white px-3 py-2 text-sm text-ssci-ink tabular-nums"
                  />
                  <button
                    type="button"
                    onClick={() => setSessionDate(todayWibIso())}
                    className="shrink-0 rounded-md border border-ssci-border-strong bg-ssci-canvas px-2.5 py-2 text-xs font-semibold text-ssci-ink hover:bg-ssci-subtle-bg"
                  >
                    Hari Ini
                  </button>
                </div>
              </div>

              <div className="min-w-0">
                <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="att-instructor-name"
                    className="text-xs font-semibold text-ssci-ink"
                  >
                    Pengajar Hari Ini
                  </label>
                  <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">
                    <Lock className="h-3 w-3" />
                    Khusus Admin &amp; Owner (Tersembunyi dari Orang Tua/Siswa)
                  </span>
                </div>
                <input
                  id="att-instructor-name"
                  type="text"
                  value={instructorName}
                  onChange={(e) => setInstructorName(e.target.value)}
                  placeholder="Contoh: Coach Dimas / Admin SSCI"
                  className="w-full rounded-md border border-ssci-border-strong bg-white px-3 py-2 text-sm text-ssci-ink"
                />
                {instructorSuggestions.length > 0 && (
                  <div className="mt-1.5 flex flex-wrap items-center gap-1">
                    <span className="text-xs text-ssci-subtle">Cepat pilih:</span>
                    {instructorSuggestions.map((name) => (
                      <button
                        key={name}
                        type="button"
                        onClick={() => setInstructorName(name)}
                        className={`rounded px-2 py-0.5 text-xs font-semibold transition-colors ${
                          instructorName === name
                            ? "bg-ssci-ink text-white"
                            : "border border-ssci-border bg-ssci-canvas text-ssci-muted hover:bg-ssci-subtle-bg"
                        }`}
                      >
                        {name}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* 1-Click Bulk Action Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-ssci-border pt-3">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => markAllDraft("present")}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-ssci-success-border bg-ssci-success-soft px-3 py-1.5 text-xs font-bold text-ssci-success hover:bg-ssci-success-soft"
                >
                  <UserCheck className="h-3.5 w-3.5" />
                  Tandai Semua Hadir
                </button>
                <button
                  type="button"
                  onClick={() => setShowHolidayBar((v) => !v)}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-slate-300 bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-800 hover:bg-slate-200"
                >
                  <CalendarOff className="h-3.5 w-3.5" />
                  Liburkan Kelas Hari Ini (SPP Utuh)
                </button>
                {savedSessionCount > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setConfirmState({
                        title: "Hapus Sesi Absensi Tanggal Ini?",
                        description: `Catatan kehadiran ${selectedClass?.name ?? ""} tanggal ${sessionDate} akan dihapus dan potongan SPP untuk sesi tersebut otomatis dikembalikan.`,
                        confirmLabel: "Ya, Hapus Sesi",
                        tone: "danger",
                        onConfirm: handleDeleteSessionAttendance,
                      })
                    }
                    className="inline-flex min-h-[36px] items-center gap-1 rounded-md border border-ssci-danger-border bg-ssci-danger-soft px-3 py-1.5 text-xs font-semibold text-ssci-danger hover:bg-ssci-danger-soft"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Hapus Sesi
                  </button>
                )}
                {records.some(
                  (r) =>
                    r.classId === selectedClassId &&
                    r.sessionDate === sessionDate &&
                    r.voidedAt
                ) && (
                  <button
                    type="button"
                    onClick={() => void handleRestoreSessionAttendance()}
                    className="inline-flex min-h-[36px] items-center gap-1 rounded-md border border-ssci-border-strong bg-white px-3 py-1.5 text-xs font-semibold text-ssci-ink hover:bg-ssci-subtle-bg"
                  >
                    Pulihkan
                  </button>
                )}
              </div>

              <Button
                disabled={saving || classStudents.length === 0}
                onClick={() => void saveAttendanceBatch()}
              >
                <CheckCircle2 className="h-4 w-4" />
                {saving
                  ? "Menyimpan..."
                  : savedSessionCount > 0
                  ? "Perbarui Absensi Kelas"
                  : "Simpan Absensi Kelas"}
              </Button>
            </div>

            {showHolidayBar && (
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
                <label
                  htmlFor="att-holiday-reason"
                  className="text-xs font-semibold text-slate-800"
                >
                  Alasan Libur:
                </label>
                <input
                  id="att-holiday-reason"
                  type="text"
                  value={holidayReason}
                  onChange={(e) => setHolidayReason(e.target.value)}
                  placeholder="Contoh: Libur Hari Raya / Turnamen Nasional"
                  className="min-w-[220px] flex-1 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs text-ssci-ink"
                />
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleQuickHolidaySave()}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-md bg-slate-900 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  <CalendarOff className="h-3.5 w-3.5" />
                  Simpan Libur (0 Potongan SPP)
                </button>
              </div>
            )}
          </div>

          {/* Active Class Summary Cards */}
          <div className="grid grid-cols-2 overflow-hidden rounded-xl border border-ssci-border bg-white sm:grid-cols-4">
            <div className="border-b border-r border-ssci-border p-3.5 sm:border-b-0">
              <p className="text-xs text-ssci-subtle">Hadir / Alpa (-1 SPP)</p>
              <p className="mt-1 font-display text-sm font-extrabold text-ssci-ink tabular-nums">
                {dailyStats.present} hadir · {dailyStats.absent} alpa
              </p>
            </div>
            <div className="border-b border-ssci-border p-3.5 sm:border-b-0 sm:border-r">
              <p className="text-xs text-ssci-subtle">Izin / Libur (Utuh)</p>
              <p className="mt-1 font-display text-sm font-extrabold text-ssci-ink tabular-nums">
                {dailyStats.excused} izin · {dailyStats.holiday} libur
              </p>
            </div>
            <div className="border-r border-ssci-border p-3.5">
              <p className="text-xs text-ssci-subtle">Status Sesi ({sessionDate})</p>
              <p
                className={`mt-1 font-display text-sm font-extrabold tabular-nums ${
                  savedSessionCount > 0
                    ? "text-ssci-success"
                    : records.some(
                          (r) =>
                            r.classId === selectedClassId &&
                            r.sessionDate === sessionDate &&
                            r.voidedAt
                        )
                      ? "text-ssci-muted line-through"
                      : "text-amber-700"
                }`}
              >
                {savedSessionCount > 0
                  ? `Tersimpan (${savedSessionCount} siswa)`
                  : records.some(
                        (r) =>
                          r.classId === selectedClassId &&
                          r.sessionDate === sessionDate &&
                          r.voidedAt
                      )
                    ? "Sesi dibatalkan"
                    : "Belum disimpan"}
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                setDailyQuotaFilter((prev) =>
                  prev === "low_or_empty" ? "all" : "low_or_empty"
                )
              }
              className={`p-3.5 text-left transition-colors ${
                dailyQuotaFilter === "low_or_empty"
                  ? "bg-ssci-rose-soft"
                  : "hover:bg-ssci-canvas"
              }`}
            >
              <p className="text-xs text-ssci-subtle">Perlu Top-Up (≤ 1 Sesi)</p>
              <p className="mt-1 font-display text-sm font-extrabold text-ssci-danger tabular-nums">
                {dailyStats.lowOrEmpty} siswa
              </p>
            </button>
          </div>

          {/* Daily Toolbar: Search, SPP Filter, Bulk +4 Class Top-Up */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-ssci-border bg-white p-3.5">
            <div className="flex flex-1 flex-wrap items-center gap-2">
              <div className="relative min-w-[210px] flex-1 sm:max-w-xs">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ssci-subtle" />
                <input
                  id="daily-spp-search"
                  type="text"
                  aria-label="Cari siswa di kelas ini"
                  value={dailySearch}
                  onChange={(e) => setDailySearch(e.target.value)}
                  placeholder="Cari nama atau username siswa..."
                  className="w-full rounded-md border border-ssci-border-strong bg-white py-1.5 pl-8 pr-3 text-xs text-ssci-ink"
                />
              </div>

              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setDailyQuotaFilter("all")}
                  className={`rounded-md border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                    dailyQuotaFilter === "all"
                      ? "border-ssci-ink bg-ssci-ink text-white"
                      : "border-ssci-border-strong bg-ssci-canvas text-ssci-muted hover:bg-ssci-subtle-bg"
                  }`}
                >
                  Semua ({classStudents.length})
                </button>
                <button
                  type="button"
                  onClick={() => setDailyQuotaFilter("low_or_empty")}
                  className={`rounded-md border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                    dailyQuotaFilter === "low_or_empty"
                      ? "border-amber-700 bg-amber-700 text-white"
                      : "border-ssci-border-strong bg-ssci-canvas text-ssci-muted hover:bg-ssci-subtle-bg"
                  }`}
                >
                  Perlu Top-Up ≤ 1 ({dailyStats.lowOrEmpty})
                </button>
                <button
                  type="button"
                  onClick={() => setDailyQuotaFilter("empty_or_arrears")}
                  className={`rounded-md border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                    dailyQuotaFilter === "empty_or_arrears"
                      ? "border-ssci-danger bg-ssci-danger text-white"
                      : "border-ssci-border-strong bg-ssci-canvas text-ssci-muted hover:bg-ssci-subtle-bg"
                  }`}
                >
                  Habis ≤ 0 ({dailyStats.empty})
                </button>
              </div>
            </div>

            <button
              type="button"
              disabled={saving || classStudents.length === 0}
              onClick={() =>
                setConfirmState({
                  title: "Top-Up +4 Sesi untuk 1 Kelas?",
                  description: `Seluruh ${classStudents.length} siswa di ${selectedClass?.name ?? "kelas ini"} akan ditambah +4 sesi pada ${formatTanggalId(todayWibIso())}. Nominal pembayaran tidak dicatat; pastikan seluruh siswa sudah berhak mendapat kuota.`,
                  confirmLabel: "Ya, Tambah +4 Sesi",
                  tone: "primary",
                  onConfirm: () => handleBulkClassTopUp(4, selectedClassId),
                })
              }
              className="inline-flex min-h-[34px] items-center gap-1 rounded-md border border-ssci-success-border bg-ssci-success-soft px-3 py-1.5 text-xs font-bold text-ssci-success hover:bg-ssci-success-soft disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" />
              +4 SPP Semua ({classStudents.length} Siswa)
            </button>
          </div>

          {/* Student List: Attendance Pills + Live SPP Balance + Quick +4 Top-Up */}
          <div className="divide-y divide-ssci-border rounded-xl border border-ssci-border bg-white">
            {classStudents.length === 0 ? (
              <div className="p-8 text-center text-sm text-ssci-muted">
                Belum ada siswa di kelas ini.
              </div>
            ) : filteredDailyStudents.length === 0 ? (
              <div className="space-y-2 p-8 text-center text-sm text-ssci-muted">
                <p>Tidak ada siswa yang cocok dengan filter/pencarian.</p>
                <button
                  type="button"
                  onClick={() => {
                    setDailySearch("");
                    setDailyQuotaFilter("all");
                  }}
                  className="inline-flex items-center rounded-md border border-ssci-border-strong bg-ssci-canvas px-3 py-1.5 text-xs font-semibold text-ssci-ink hover:bg-ssci-subtle-bg"
                >
                  Reset Filter
                </button>
              </div>
            ) : (
              pagedDailyStudents.map((stu, idx) => {
                const status = draftStatuses[stu.id] ?? "present";
                const sum = summaries[stu.id];
                const badge = sppBadgeStyle(sum);
                const busy = busyStudentId === stu.id;
                const isCustomOpen = customTopUpFor === stu.id;

                return (
                  <div key={stu.id} className="p-4 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs text-ssci-subtle tabular-nums">
                            {String(idx + 1).padStart(2, "0")}
                          </span>
                          <p className="text-sm font-bold text-ssci-ink">
                            {stu.name}
                          </p>
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-xs font-bold tabular-nums ${badge.cls}`}
                          >
                            {badge.label}
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-ssci-subtle tabular-nums">
                          @{stu.username} · Ditambahkan: {sum?.totalPurchasedSessions ?? 0} ·
                          Terpakai: {sum?.totalDeductedSessions ?? 0} · Izin/Libur:{" "}
                          {(sum?.excusedSessions ?? 0) + (sum?.holidaySessions ?? 0)}
                        </p>
                      </div>

                      {/* 1-Click Top-Up + WhatsApp Copy */}
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setConfirmState({
                            title: "Tambahkan 4 Sesi Kuota?",
                            description: `${stu.name}: ${badge.label} → ${
                              (sum?.remainingSessions ?? 0) + 4
                            } sesi. Nominal pembayaran tidak dicatat. Lanjutkan hanya jika kuota sudah disetujui.`,
                            confirmLabel: "Ya, Tambah 4 Sesi",
                            tone: "primary",
                            onConfirm: () => handleTopUpSpp(stu.id, 4),
                          })}
                          className="inline-flex min-h-[44px] items-center gap-1 rounded-md border border-ssci-success-border bg-ssci-success-soft px-2.5 py-1 text-xs font-bold text-ssci-success hover:bg-ssci-success-soft disabled:opacity-50"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          +4 SPP
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setCustomTopUpFor(isCustomOpen ? null : stu.id);
                            setCustomDelta("4");
                            setCustomAmountIdr("");
                            setCustomNote("Penambahan kuota SPP");
                          }}
                          className="min-h-[44px] rounded-md border border-ssci-border-strong bg-white px-2.5 py-1 text-xs font-semibold text-ssci-muted hover:bg-ssci-subtle-bg"
                        >
                          {isCustomOpen ? "Tutup" : "Kustom"}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleCopyParentWa(stu.id)}
                          title="Salin info status & sisa SPP untuk Orang Tua (tanpa nama pengajar)"
                          className="inline-flex min-h-[44px] items-center gap-1 rounded-md border border-ssci-border-strong bg-ssci-canvas px-2.5 py-1 text-xs font-semibold text-ssci-ink hover:bg-ssci-subtle-bg"
                        >
                          {copiedWaId === stu.id ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-emerald-700" />
                              Tersalin
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5 text-ssci-rose-ink" />
                              Salin WA
                            </>
                          )}
                        </button>
                      </div>
                    </div>

                    {/* Status Pills + Optional Note */}
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                      <div className="flex flex-wrap gap-1.5">
                        {STATUS_ORDER.map((st) => {
                          const active = status === st;
                          const meta = ATTENDANCE_STATUS_META[st];
                          const activeColor =
                            st === "present"
                              ? "border-ssci-success bg-ssci-success text-white"
                              : st === "excused"
                              ? "border-sky-700 bg-sky-700 text-white"
                              : st === "absent"
                              ? "border-ssci-danger bg-ssci-danger text-white"
                              : "border-slate-800 bg-slate-800 text-white";

                          return (
                            <button
                              key={st}
                              type="button"
                              onClick={() =>
                                setDraftStatuses((prev) => ({
                                  ...prev,
                                  [stu.id]: st,
                                }))
                              }
                              className={`rounded-md border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                                active
                                  ? activeColor
                                  : "border-ssci-border-strong bg-ssci-canvas text-ssci-muted hover:bg-ssci-subtle-bg"
                              }`}
                            >
                              {meta.label} ({meta.sppDelta === -1 ? "-1" : "0"})
                            </button>
                          );
                        })}
                      </div>

                      <input
                        type="text"
                        aria-label={`Catatan kehadiran ${stu.name}`}
                        value={draftNotes[stu.id] ?? ""}
                        onChange={(e) =>
                          setDraftNotes((prev) => ({
                            ...prev,
                            [stu.id]: e.target.value,
                          }))
                        }
                        placeholder="Catatan singkat (opsional, terlihat di rapor anak)..."
                        className="flex-1 rounded-md border border-ssci-border bg-ssci-canvas px-3 py-1.5 text-xs text-ssci-ink"
                      />
                    </div>

                    {/* Inline Custom Top-Up Form */}
                    {isCustomOpen && (
                      <div className="space-y-2.5 rounded-lg border border-ssci-border bg-ssci-canvas p-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-semibold text-ssci-muted">
                            Preset paket cepat:
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setCustomDelta("4");
                              setCustomNote("Penambahan kuota 4 sesi");
                            }}
                            className="rounded border border-ssci-success-border bg-ssci-success-soft px-2 py-1 text-xs font-bold text-ssci-success hover:bg-ssci-success-soft"
                          >
                            +4 Sesi
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setCustomDelta("8");
                              setCustomNote("Penambahan kuota 8 sesi");
                            }}
                            className="rounded border border-ssci-success-border bg-ssci-success-soft px-2 py-1 text-xs font-bold text-ssci-success hover:bg-ssci-success-soft"
                          >
                            +8 Sesi
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setCustomDelta("12");
                              setCustomNote("Penambahan kuota 12 sesi");
                            }}
                            className="rounded border border-ssci-success-border bg-ssci-success-soft px-2 py-1 text-xs font-bold text-ssci-success hover:bg-ssci-success-soft"
                          >
                            +12 Sesi
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setCustomDelta("-1");
                              setCustomNote("Koreksi manual -1 sesi SPP");
                            }}
                            className="rounded border border-ssci-danger-border bg-ssci-danger-soft px-2 py-1 text-xs font-bold text-ssci-danger hover:bg-ssci-danger-soft"
                          >
                            -1 Koreksi
                          </button>
                        </div>

                        <div className="flex flex-wrap items-end gap-2">
                        <div>
                          <label
                            htmlFor={`spp-delta-${stu.id}`}
                            className="mb-1 block text-xs font-semibold text-ssci-muted"
                          >
                            Tambah/Koreksi Sesi
                          </label>
                          <input
                            id={`spp-delta-${stu.id}`}
                            type="number"
                            min={-50}
                            max={100}
                            value={customDelta}
                            onChange={(e) => setCustomDelta(e.target.value)}
                            className="w-24 rounded-md border border-ssci-border-strong bg-white px-2.5 py-1.5 text-xs font-bold text-ssci-ink tabular-nums"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor={`spp-idr-${stu.id}`}
                            className="mb-1 block text-xs font-semibold text-ssci-muted"
                          >
                            Nominal diterima Rp (opsional)
                          </label>
                          <input
                            id={`spp-idr-${stu.id}`}
                            type="number"
                            min={0}
                            step={1000}
                            value={customAmountIdr}
                            onChange={(e) => setCustomAmountIdr(e.target.value)}
                            placeholder="Contoh: 350000"
                            className="w-36 rounded-md border border-ssci-border-strong bg-white px-2.5 py-1.5 text-xs text-ssci-ink tabular-nums"
                          />
                        </div>
                        <div className="min-w-[180px] flex-1">
                          <label
                            htmlFor={`spp-note-${stu.id}`}
                            className="mb-1 block text-xs font-semibold text-ssci-muted"
                          >
                            Keterangan Transaksi
                          </label>
                          <input
                            id={`spp-note-${stu.id}`}
                            type="text"
                            value={customNote}
                            onChange={(e) => setCustomNote(e.target.value)}
                            className="w-full rounded-md border border-ssci-border-strong bg-white px-2.5 py-1.5 text-xs text-ssci-ink"
                          />
                        </div>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            const delta = Number(customDelta);
                            const amount = customAmountIdr.trim() ? Number(customAmountIdr) : null;
                            if (!Number.isInteger(delta) || delta === 0 || delta < -50 || delta > 100 ||
                                (amount != null && (!Number.isInteger(amount) || amount < 0 || amount > 100_000_000))) {
                              setToast({ type: "err", text: "Isi jumlah sesi dan nominal yang valid sebelum menyimpan." });
                              return;
                            }
                            setConfirmState({
                              title: delta > 0 ? "Tambahkan Kuota SPP?" : "Koreksi Kuota SPP?",
                              description: `${stu.name}: ${sum?.remainingSessions ?? 0} → ${(sum?.remainingSessions ?? 0) + delta} sesi. ${amount == null ? "Nominal pembayaran tidak dicatat." : `Nominal diterima Rp ${amount.toLocaleString("id-ID")}.`} ${customNote.trim()}`,
                              confirmLabel: "Ya, Simpan Transaksi",
                              tone: "primary",
                              onConfirm: () => handleTopUpSpp(stu.id, delta, amount, customNote),
                            });
                          }}
                          className="rounded-md bg-ssci-ink px-3.5 py-1.5 text-xs font-bold text-white hover:bg-ssci-ink-hover disabled:opacity-50"
                        >
                          Simpan Transaksi
                        </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
          {filteredDailyStudents.length > 0 && (
            <div className="flex items-center justify-between text-xs text-ssci-muted">
              <span>
                Halaman {dailyPage} / {pageCount(filteredDailyStudents.length)}
              </span>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  disabled={dailyPage <= 1}
                  onClick={() => setDailyPage((p) => Math.max(1, p - 1))}
                  className="rounded-md border border-ssci-border-strong px-2.5 py-1 font-semibold disabled:opacity-40"
                >
                  Sebelumnya
                </button>
                <button
                  type="button"
                  disabled={dailyPage >= pageCount(filteredDailyStudents.length)}
                  onClick={() => setDailyPage((p) => p + 1)}
                  className="rounded-md border border-ssci-border-strong px-2.5 py-1 font-semibold disabled:opacity-40"
                >
                  Berikutnya
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* SUB-MODE 2: OWNER RECAP (INSTRUCTORS + SCHOOL SPP LEDGER + CSV) */}
      {subMode === "owner_recap" && (
        <div className="space-y-5">
          {/* Owner KPI Row */}
          <div className="grid grid-cols-2 overflow-hidden rounded-xl border border-ssci-border bg-white sm:grid-cols-4">
            <div className="border-b border-r border-ssci-border p-4 sm:border-b-0">
              <p className="text-xs text-ssci-subtle">Hadir Hari Ini (WIB)</p>
              <p className="mt-1 font-display text-2xl font-extrabold text-ssci-success tabular-nums">
                {ownerKpi.todayPresent} siswa
              </p>
            </div>
            <div className="border-b border-ssci-border p-4 sm:border-b-0 sm:border-r">
              <p className="text-xs text-ssci-subtle">Total Sisa Kuota Aktif</p>
              <p className="mt-1 font-display text-2xl font-extrabold text-ssci-ink tabular-nums">
                {ownerKpi.totalRemaining} sesi
              </p>
            </div>
            <div className="border-r border-ssci-border p-4">
              <p className="text-xs text-ssci-subtle">Sisa 1 Sesi (Hampir Habis)</p>
              <p className="mt-1 font-display text-2xl font-extrabold text-amber-700 tabular-nums">
                {ownerKpi.lowCount} siswa
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs text-ssci-subtle">SPP Habis / Menunggak</p>
              <p className="mt-1 font-display text-2xl font-extrabold text-ssci-danger tabular-nums">
                {ownerKpi.emptyCount} siswa
              </p>
            </div>
          </div>

          {/* Filter Bar */}
          <div className="flex flex-wrap items-end justify-between gap-3 rounded-xl border border-ssci-border bg-white p-4">
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label
                  htmlFor="recap-student-search"
                  className="mb-1 block text-xs font-semibold text-ssci-muted"
                >
                  Cari Siswa
                </label>
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ssci-subtle" />
                  <input
                    id="recap-student-search"
                    type="text"
                    value={recapSearch}
                    onChange={(e) => setRecapSearch(e.target.value)}
                    placeholder="Nama / username..."
                    className="w-44 rounded-md border border-ssci-border-strong bg-white py-1.5 pl-8 pr-2.5 text-xs text-ssci-ink"
                  />
                </div>
              </div>
              <div>
                <label
                  htmlFor="recap-from-date"
                  className="mb-1 block text-xs font-semibold text-ssci-muted"
                >
                  Dari Tanggal
                </label>
                <input
                  id="recap-from-date"
                  type="date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="rounded-md border border-ssci-border-strong bg-white px-2.5 py-1.5 text-xs text-ssci-ink"
                />
              </div>
              <div>
                <label
                  htmlFor="recap-to-date"
                  className="mb-1 block text-xs font-semibold text-ssci-muted"
                >
                  Sampai Tanggal
                </label>
                <input
                  id="recap-to-date"
                  type="date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  className="rounded-md border border-ssci-border-strong bg-white px-2.5 py-1.5 text-xs text-ssci-ink"
                />
              </div>
              <div>
                <label
                  htmlFor="recap-class-filter"
                  className="mb-1 block text-xs font-semibold text-ssci-muted"
                >
                  Filter Kelas
                </label>
                <select
                  id="recap-class-filter"
                  value={recapClassFilter}
                  onChange={(e) => setRecapClassFilter(e.target.value)}
                  className="rounded-md border border-ssci-border-strong bg-white px-2.5 py-1.5 text-xs text-ssci-ink"
                >
                  <option value="all">Semua Kelas</option>
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="recap-quota-filter"
                  className="mb-1 block text-xs font-semibold text-ssci-muted"
                >
                  Filter Kuota SPP
                </label>
                <select
                  id="recap-quota-filter"
                  value={quotaFilter}
                  onChange={(e) => setQuotaFilter(e.target.value as QuotaFilter)}
                  className="rounded-md border border-ssci-border-strong bg-white px-2.5 py-1.5 text-xs text-ssci-ink"
                >
                  <option value="all">Semua Siswa ({students.length})</option>
                  <option value="low_or_empty">Perlu Perpanjangan (Sisa ≤ 1)</option>
                  <option value="empty_or_arrears">Habis / Menunggak (≤ 0)</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {recapClassFilter !== "all" && (
                <button
                  type="button"
                  onClick={() =>
                    setConfirmState({
                      title: "Top-Up +4 Sesi untuk 1 Kelas?",
                      description: `Seluruh siswa di kelas terpilih akan ditambah +4 sesi pada ${formatTanggalId(todayWibIso())}. Nominal pembayaran tidak dicatat; pastikan seluruh siswa sudah berhak mendapat kuota.`,
                      confirmLabel: "Ya, Tambah +4 Sesi",
                      tone: "primary",
                      onConfirm: () => handleBulkClassTopUp(4, recapClassFilter),
                    })
                  }
                  className="inline-flex min-h-[34px] items-center gap-1 rounded-md border border-ssci-success-border bg-ssci-success-soft px-3 py-1.5 text-xs font-bold text-ssci-success hover:bg-ssci-success-soft"
                >
                  <Plus className="h-3.5 w-3.5" />
                  +4 Sesi Semua Siswa Kelas Ini
                </button>
              )}
              <button
                type="button"
                onClick={() => void handleExportExcel()}
                disabled={exportingExcel}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-md bg-ssci-success px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-ssci-success disabled:opacity-50"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                {exportingExcel ? "Membuat Excel..." : "Export Excel (.xlsx)"}
              </button>
              <button
                type="button"
                onClick={exportAttendanceAndSppCsv}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-md border border-ssci-border-strong bg-white px-3.5 py-1.5 text-xs font-semibold text-ssci-ink hover:bg-ssci-subtle-bg"
              >
                <Download className="h-3.5 w-3.5" />
                Export CSV
              </button>
            </div>
          </div>

          {/* Owner-Only Instructor Teaching Recap */}
          <div className="rounded-xl border border-ssci-border bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-base font-bold text-ssci-ink">
                  Rekap Pengajar Hari Itu (Khusus Admin &amp; Owner)
                </h3>
                <p className="text-xs text-ssci-subtle">
                  Catatan ini hanya tampil di Panel Admin &amp; Owner (otomatis tersembunyi dari Orang Tua &amp; Siswa).
                </p>
              </div>
              <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                <Lock className="h-3 w-3" />
                Internal SSCI
              </span>
            </div>

            {instructorSummaries.length === 0 ? (
              <p className="mt-3 text-xs text-ssci-subtle">
                Belum ada sesi kelas yang tercatat pada rentang tanggal ini.
              </p>
            ) : (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-ssci-border-strong text-ssci-subtle">
                      <th className="py-2 pr-3 font-semibold">Nama Pengajar</th>
                      <th className="py-2 pr-3 font-semibold">Sesi Mengajar Aktif</th>
                      <th className="py-2 pr-3 font-semibold">Sesi Diliburkan</th>
                      <th className="py-2 font-semibold">Tanggal Tercatat</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-ssci-border">
                    {instructorSummaries.map((inst) => (
                      <tr key={inst.instructorName}>
                        <td className="py-2.5 pr-3 font-bold text-ssci-ink">
                          {inst.instructorName}
                        </td>
                        <td className="py-2.5 pr-3 font-mono font-bold text-ssci-success tabular-nums">
                          {inst.activeSessions} sesi
                        </td>
                        <td className="py-2.5 pr-3 font-mono text-ssci-subtle tabular-nums">
                          {inst.holidaySessions} sesi
                        </td>
                        <td className="py-2.5 text-ssci-muted tabular-nums">
                          {inst.dates.slice(0, 6).join(", ")}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* All Students SPP Quota Table */}
          <div className="overflow-x-auto rounded-xl border border-ssci-border bg-white">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="border-b border-ssci-border-strong bg-ssci-bg text-ssci-muted">
                <tr>
                  <th className="px-4 py-3 font-semibold">Siswa</th>
                  <th className="px-3 py-3 font-semibold">Kelas</th>
                  <th className="px-3 py-3 font-semibold">Top-Up</th>
                  <th className="px-3 py-3 font-semibold">Hadir</th>
                  <th className="px-3 py-3 font-semibold">Alpa</th>
                  <th className="px-3 py-3 font-semibold">Izin/Libur</th>
                  <th className="px-3 py-3 font-semibold">Sisa SPP</th>
                  <th className="px-4 py-3 text-right font-semibold">Aksi Cepat</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ssci-border">
                {pagedRecapStudents.map((stu) => {
                  const cls = classes.find((c) => c.id === stu.classId);
                  const sum = summaries[stu.id];
                  const badge = sppBadgeStyle(sum);
                  return (
                    <tr key={stu.id} className="hover:bg-ssci-canvas">
                      <td className="px-4 py-3 font-bold text-ssci-ink">
                        {stu.name}
                      </td>
                      <td className="px-3 py-3 text-ssci-muted">
                        {cls?.name ?? stu.classId}
                      </td>
                      <td className="px-3 py-3 font-mono tabular-nums">
                        {sum?.totalPurchasedSessions ?? 0}
                      </td>
                      <td className="px-3 py-3 font-mono text-ssci-success tabular-nums">
                        {sum?.usedPresentSessions ?? 0}
                      </td>
                      <td className="px-3 py-3 font-mono text-ssci-danger tabular-nums">
                        {sum?.usedAbsentSessions ?? 0}
                      </td>
                      <td className="px-3 py-3 font-mono text-ssci-muted tabular-nums">
                        {(sum?.excusedSessions ?? 0) + (sum?.holidaySessions ?? 0)}
                      </td>
                      <td className="px-3 py-3">
                        <span
                          className={`inline-block rounded-full border px-2 py-0.5 font-bold tabular-nums ${badge.cls}`}
                        >
                          {badge.label}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          disabled={busyStudentId === stu.id}
                          onClick={() => setConfirmState({
                            title: "Tambahkan 4 Sesi Kuota?",
                            description: `${stu.name}: ${badge.label} → ${
                              (sum?.remainingSessions ?? 0) + 4
                            } sesi. Nominal pembayaran tidak dicatat. Lanjutkan hanya jika kuota sudah disetujui.`,
                            confirmLabel: "Ya, Tambah 4 Sesi",
                            tone: "primary",
                            onConfirm: () => handleTopUpSpp(stu.id, 4),
                          })}
                          className="inline-flex min-h-[44px] items-center gap-1 rounded border border-ssci-success-border bg-ssci-success-soft px-2.5 py-1 font-bold text-ssci-success hover:bg-ssci-success-soft disabled:opacity-50"
                        >
                          +4 SPP
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {filteredRecapStudents.length > 0 && (
            <div className="flex items-center justify-between text-xs text-ssci-muted">
              <span>
                Halaman {recapPage} / {pageCount(filteredRecapStudents.length)}
              </span>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  disabled={recapPage <= 1}
                  onClick={() => setRecapPage((p) => Math.max(1, p - 1))}
                  className="rounded-md border border-ssci-border-strong px-2.5 py-1 font-semibold disabled:opacity-40"
                >
                  Sebelumnya
                </button>
                <button
                  type="button"
                  disabled={recapPage >= pageCount(filteredRecapStudents.length)}
                  onClick={() => setRecapPage((p) => p + 1)}
                  className="rounded-md border border-ssci-border-strong px-2.5 py-1 font-semibold disabled:opacity-40"
                >
                  Berikutnya
                </button>
              </div>
            </div>
          )}

          {/* Recent Top-Up Ledger History (with Undo) */}
          <div className="rounded-xl border border-ssci-border bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-base font-bold text-ssci-ink">Riwayat perubahan kuota SPP</h3>
                <p className="text-xs text-ssci-muted">Nominal kosong berarti pembayaran belum dicatat di sistem, bukan Rp 0. Transaksi batal tetap tersimpan untuk audit. Gunakan halaman riwayat untuk melihat semua transaksi.</p>
              </div>
              <label className="text-xs font-semibold text-ssci-ink" htmlFor="spp-ledger-student">
                Siswa
                <select id="spp-ledger-student" value={ledgerStudentId} onChange={(e) => { setLedgerPage(1); setLedgerStudentId(e.target.value); }} className="ml-2 min-h-[44px] rounded-md border border-ssci-border-strong bg-white px-2 text-xs">
                  <option value="">Semua siswa</option>
                  {students.map((stu) => <option key={stu.id} value={stu.id}>{stu.name}</option>)}
                </select>
              </label>
            </div>
            {ledger.length === 0 ? (
              <p className="mt-2 text-xs text-ssci-subtle">
                Belum ada transaksi kuota SPP yang tercatat.
              </p>
            ) : (
              <div className="mt-3 divide-y divide-ssci-border">
                {ledger.map((entry) => {
                  const stu = students.find((s) => s.id === entry.studentId);
                  return (
                    <div
                      key={entry.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
                    >
                      <div className={entry.voidedAt ? "opacity-70 line-through" : ""}>
                        <p className="font-bold text-ssci-ink">
                          {stu?.name ?? entry.studentId} ·{" "}
                          <span className="font-mono text-ssci-success">
                            {entry.deltaSessions > 0
                              ? `+${entry.deltaSessions}`
                              : entry.deltaSessions}{" "}
                            sesi
                          </span>
                          {entry.amountIdr != null ? (
                            <span className="ml-1.5 font-mono text-ssci-muted">
                              (Rp {entry.amountIdr.toLocaleString("id-ID")})
                            </span>
                          ) : <span className="ml-1.5 text-amber-800">Nominal belum dicatat</span>}
                        </p>
                        <p className="text-ssci-subtle tabular-nums">
                          {formatTanggalId(entry.paymentDate)} · {entry.note || "Perubahan kuota SPP"} · Oleh{" "}
                          {entry.recordedBy ?? "Admin"}
                          {entry.voidedAt ? ` · Dibatalkan ${formatTanggalId(entry.voidedAt)} oleh ${entry.voidedBy ?? "Admin"}` : ""}
                        </p>
                      </div>
                      {entry.voidedAt ? (
                        <button
                          type="button"
                          onClick={() => void handleRestoreLedgerEntry(entry)}
                          className="inline-flex min-h-11 items-center gap-1 rounded border border-ssci-border-strong bg-white px-2.5 py-1 font-semibold text-ssci-ink hover:bg-ssci-subtle-bg"
                        >
                          Pulihkan
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmState({
                              title: "Batalkan Transaksi Top-Up SPP?",
                              description: `Entri ${entry.deltaSessions} sesi untuk ${stu?.name ?? entry.studentId} pada ${entry.paymentDate} akan dibatalkan. Baris tetap tersimpan dan bisa dipulihkan.`,
                              confirmLabel: "Ya, Batalkan",
                              tone: "danger",
                              onConfirm: () => handleDeleteLedgerEntry(entry),
                            })
                          }
                          className="inline-flex min-h-[44px] items-center gap-1 rounded border border-ssci-danger-border bg-ssci-danger-soft px-2.5 py-1 font-semibold text-ssci-danger hover:bg-ssci-danger-soft"
                        >
                          <Trash2 className="h-3 w-3" />
                          Batalkan
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
            {(ledgerPage > 1 || ledgerHasMore) && (
              <div className="mt-3 flex items-center justify-end gap-3 text-xs text-ssci-ink">
                <button type="button" disabled={ledgerPage === 1} onClick={() => setLedgerPage((page) => page - 1)} className="min-h-11 rounded-md border border-ssci-border-strong px-3 font-semibold disabled:opacity-40">Sebelumnya</button>
                <span>Halaman {ledgerPage}</span>
                <button type="button" disabled={!ledgerHasMore} onClick={() => setLedgerPage((page) => page + 1)} className="min-h-11 rounded-md border border-ssci-border-strong px-3 font-semibold disabled:opacity-40">Berikutnya</button>
              </div>
            )}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmState)}
        title={confirmState?.title ?? ""}
        description={confirmState?.description ?? ""}
        confirmLabel={confirmState?.confirmLabel ?? "Ya"}
        danger={confirmState?.tone !== "primary"}
        onCancel={() => setConfirmState(null)}
        onConfirm={async () => {
          const fn = confirmState?.onConfirm;
          setConfirmState(null);
          if (fn) await fn();
        }}
      />
    </div>
  );
}
