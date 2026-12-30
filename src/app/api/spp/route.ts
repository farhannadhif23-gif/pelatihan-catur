import { NextRequest, NextResponse } from "next/server";
import { apiErrorResponse } from "@/lib/server/errors";
import { INITIAL_STUDENTS } from "@/data/student-roster";
import { getServerSession, isSameOriginRequest } from "@/lib/auth";
import {
  addSppLedgerEntriesBatch,
  addSppLedgerEntry,
  deleteSppLedgerEntry,
  getAllStudentsSppSummaries,
  getStudentSppSummary,
  getWorkspacePayload,
  listSppLedgerEntries,
  restoreSppLedgerEntry,
  toPublicSppEntry,
} from "@/lib/db/repository";
import { resolveSchoolStudents } from "@/lib/school-roster";
import { isCalendarDateOnOrBeforeTodayWib, todayWibIso } from "@/lib/security";
import type { StudentRecord } from "@/types/ssci";

/** Optional idempotency key from the client; a replayed submit must not double-credit. */
function readIdempotencyKey(req: NextRequest): string | undefined {
  const key = req.headers.get("Idempotency-Key");
  return key && /^[a-z0-9-]{16,80}$/i.test(key) ? key : undefined;
}

async function resolveSchoolStudentIds(): Promise<
  { ok: true; ids: string[] } | { ok: false; error: string }
> {
  const ws = await getWorkspacePayload();
  const roster = resolveSchoolStudents(ws, {
    production: process.env.NODE_ENV === "production",
    fallback: INITIAL_STUDENTS,
  });
  if (!roster.ok) return roster;
  return { ok: true, ids: roster.students.map((s: StudentRecord) => s.id) };
}

export async function GET(req: NextRequest) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const requestedStudentId = req.nextUrl.searchParams.get("studentId")?.trim();

  if (session.role !== "admin") {
    const ownStudentId = session.studentId ?? session.id;
    if (requestedStudentId && requestedStudentId !== ownStudentId) {
      return NextResponse.json(
        { error: "Akses ditolak: Anda hanya boleh melihat kuota SPP sendiri." },
        { status: 403 }
      );
    }

    const [summary, entries] = await Promise.all([
      getStudentSppSummary(ownStudentId),
      listSppLedgerEntries({ studentId: ownStudentId, limit: 20 }),
    ]);

    return NextResponse.json({
      ok: true,
      summary,
      ledger: entries.map(toPublicSppEntry),
    });
  }

  const roster = await resolveSchoolStudentIds();
  if (!roster.ok) {
    return NextResponse.json({ error: roster.error }, { status: 503 });
  }
  const studentIds = roster.ids;
  if (requestedStudentId && !studentIds.includes(requestedStudentId)) {
    return NextResponse.json({ error: "Siswa tidak ditemukan di database sekolah." }, { status: 400 });
  }
  const pageText = req.nextUrl.searchParams.get("page") ?? "1";
  const page = Number(pageText);
  if (!/^[1-9]\d*$/.test(pageText) || !Number.isSafeInteger(page) || page > 10_000) {
    return NextResponse.json({ error: "Halaman riwayat tidak valid." }, { status: 400 });
  }
  const pageSize = 50;
  const [summaries, ledgerPage] = await Promise.all([
    getAllStudentsSppSummaries(studentIds),
    listSppLedgerEntries({
      studentId: requestedStudentId || undefined,
      limit: pageSize + 1,
      offset: (page - 1) * pageSize,
      includeVoided: true,
    }),
  ]);

  return NextResponse.json({
    ok: true,
    summaries,
    ledger: ledgerPage.slice(0, pageSize),
    ledgerPage: page,
    ledgerHasMore: ledgerPage.length > pageSize,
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
      { error: "Forbidden: hanya Admin SSCI yang dapat mengelola kuota SPP." },
      { status: 403 }
    );
  }

  try {
    const body = (await req.json()) as {
      action?: "topup" | "bulk_topup" | "restore";
      id?: string;
      studentId?: string;
      studentIds?: string[];
      deltaSessions?: number;
      amountIdr?: number | null;
      paymentDate?: string;
      note?: string;
    };

    if (body.action === "restore") {
      const roster = await resolveSchoolStudentIds();
      if (!roster.ok) {
        return NextResponse.json({ error: roster.error }, { status: 503 });
      }
      const entryId = body.id?.trim() ?? "";
      if (!entryId) {
        return NextResponse.json({ error: "ID transaksi SPP wajib diisi." }, { status: 400 });
      }
      const restored = await restoreSppLedgerEntry(entryId);
      if (!restored) {
        return NextResponse.json({ error: "Transaksi SPP batal tidak ditemukan." }, { status: 404 });
      }
      const summaries = await getAllStudentsSppSummaries(roster.ids);
      return NextResponse.json({ ok: true, summaries });
    }

    const delta = Number(body.deltaSessions);
    if (
      !Number.isInteger(delta) ||
      delta === 0 ||
      delta < -50 ||
      delta > 100
    ) {
      return NextResponse.json(
        { error: "Jumlah sesi SPP harus bilangan bulat antara -50 sampai 100 (bukan 0)." },
        { status: 400 }
      );
    }

    const paymentDate = body.paymentDate?.trim() || todayWibIso();
    if (!isCalendarDateOnOrBeforeTodayWib(paymentDate)) {
      return NextResponse.json(
        { error: "Tanggal pembayaran wajib YYYY-MM-DD dan tidak boleh setelah hari ini (WIB)." },
        { status: 400 }
      );
    }

    const amountIdr =
      typeof body.amountIdr === "number" &&
      Number.isInteger(body.amountIdr) &&
      body.amountIdr >= 0 &&
      body.amountIdr <= 100_000_000
        ? body.amountIdr
        : body.amountIdr === null || body.amountIdr === undefined
        ? null
        : -1;

    if (amountIdr === -1) {
      return NextResponse.json(
        { error: "Nominal pembayaran Rp harus bernilai 0 sampai 100.000.000." },
        { status: 400 }
      );
    }

    const roster = await resolveSchoolStudentIds();
    if (!roster.ok) {
      return NextResponse.json({ error: roster.error }, { status: 503 });
    }
    const validIds = new Set(roster.ids);
    const note = (body.note ?? "").trim().slice(0, 160);

    if (body.action === "bulk_topup") {
      const targets = Array.isArray(body.studentIds)
        ? Array.from(
            new Set(
              body.studentIds
                .filter((id): id is string => typeof id === "string")
                .map((id) => id.trim())
                .filter((id) => validIds.has(id))
            )
          )
        : [];
      if (targets.length === 0 || targets.length > 50) {
        return NextResponse.json(
          { error: "Pilih 1–50 siswa unik yang valid untuk top-up massal." },
          { status: 400 }
        );
      }

      const entries = await addSppLedgerEntriesBatch(
        targets.map((sid) => ({
          studentId: sid,
          deltaSessions: delta,
          amountIdr,
          paymentDate,
          note: note || `Paket +${delta} Sesi SPP`,
          recordedBy: session.name,
        })),
        readIdempotencyKey(req)
      );
      const summaries = await getAllStudentsSppSummaries(Array.from(validIds));
      return NextResponse.json({ ok: true, entries, summaries }, { status: 201 });
    }

    const studentId = body.studentId?.trim() ?? "";
    if (!studentId || !validIds.has(studentId)) {
      return NextResponse.json(
        { error: "Siswa tidak ditemukan di database sekolah." },
        { status: 400 }
      );
    }

    const entry = await addSppLedgerEntry(
      {
        studentId,
        deltaSessions: delta,
        amountIdr,
        paymentDate,
        note: note || (delta > 0 ? `Pembayaran Paket +${delta} Sesi` : `Koreksi ${delta} Sesi`),
        recordedBy: session.name,
      },
      readIdempotencyKey(req)
    );

    const summaries = await getAllStudentsSppSummaries(Array.from(validIds));
    return NextResponse.json(
      { ok: true, entry, summaries },
      { status: 201 }
    );
  } catch (error) {
    return apiErrorResponse(error, "/api/spp", "Gagal menyimpan transaksi SPP.");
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
      { error: "Forbidden: hanya Admin SSCI yang dapat membatalkan transaksi SPP." },
      { status: 403 }
    );
  }

  const entryId = req.nextUrl.searchParams.get("id")?.trim() ?? "";
  if (!entryId) {
    return NextResponse.json(
      { error: "ID transaksi SPP wajib diisi." },
      { status: 400 }
    );
  }

  const deleted = await deleteSppLedgerEntry(entryId, session.name);
  if (!deleted) {
    return NextResponse.json(
      { error: "Transaksi SPP tidak ditemukan." },
      { status: 404 }
    );
  }

  const roster = await resolveSchoolStudentIds();
  if (!roster.ok) {
    return NextResponse.json({ error: roster.error }, { status: 503 });
  }
  const summaries = await getAllStudentsSppSummaries(roster.ids);

  return NextResponse.json({
    ok: true,
    summaries,
  });
}
