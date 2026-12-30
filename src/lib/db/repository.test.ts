import fs from "fs";
import os from "os";
import path from "path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Fail-closed + local-durability contract for the dual-backend repository.
 *
 * DATABASE_URL points at a refused local port so bootstrap fails instantly.
 * DATA_DIR is derived from process.cwd() at module load, so every test chdir's
 * into a fresh temp directory BEFORE importing the repository: the developer's
 * real ./data store is never read or written.
 */
const UNREACHABLE_URL = "postgres://user:pass@127.0.0.1:1/ssci_test";
const STORE_FILE = path.join("data", "ssci-v3-store.json");

const pgGlobals = globalThis as unknown as {
  __ssciPgClient?: { end(opts?: { timeout?: number }): Promise<void> };
  __ssciDrizzle?: unknown;
  __ssciPgBootstrapped?: boolean;
  __ssciPgBootstrap?: Promise<boolean>;
  __ssciLocalV3Db?: unknown;
};

const tempDirs: string[] = [];
const originalCwd = process.cwd();

// The fail-closed path deliberately logs the bootstrap failure; keep test output pristine.
let quiet: Array<{ mockRestore(): void }> = [];
beforeEach(() => {
  quiet = [
    vi.spyOn(console, "error").mockImplementation(() => {}),
    vi.spyOn(console, "warn").mockImplementation(() => {}),
  ];
});
afterEach(() => {
  for (const spy of quiet) spy.mockRestore();
});

async function loadRepository(env: { DATABASE_URL?: string }) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ssci-repo-"));
  tempDirs.push(tmp);
  delete pgGlobals.__ssciLocalV3Db;
  delete pgGlobals.__ssciPgBootstrapped;
  delete pgGlobals.__ssciPgBootstrap;
  if (env.DATABASE_URL) process.env.DATABASE_URL = env.DATABASE_URL;
  else delete process.env.DATABASE_URL;
  process.chdir(tmp);
  vi.resetModules();
  return import("./repository");
}

/** Make every local-store write fail: a FILE named `data` blocks the directory. */
function blockDataDirectory() {
  fs.writeFileSync(path.join(process.cwd(), "data"), "not a directory");
}

/** Make the final rename fail while reads still work: a DIRECTORY sits where the store file was. */
function blockStoreRename() {
  const file = path.join(process.cwd(), STORE_FILE);
  fs.rmSync(file);
  fs.mkdirSync(file);
}

const sppInput = {
  studentId: "stu-test-1",
  deltaSessions: 4,
  amountIdr: 400_000,
  paymentDate: "2026-12-27",
  recordedBy: "Admin Test",
};

const attendanceInput = {
  classId: "cls-a",
  sessionDate: "2026-12-27",
  instructorName: "Coach Test",
  recordedBy: "Admin Test",
  entries: [{ studentId: "stu-test-1", status: "present" as const }],
};

beforeAll(async () => {
  await pgGlobals.__ssciPgClient?.end({ timeout: 0 }).catch(() => {});
  pgGlobals.__ssciPgClient = undefined;
  pgGlobals.__ssciDrizzle = undefined;
});

afterAll(async () => {
  process.chdir(originalCwd);
  delete process.env.DATABASE_URL;
  await pgGlobals.__ssciPgClient?.end({ timeout: 0 }).catch(() => {});
  pgGlobals.__ssciPgClient = undefined;
  pgGlobals.__ssciDrizzle = undefined;
  for (const dir of tempDirs) fs.rmSync(dir, { recursive: true, force: true });
});

describe("repository when DATABASE_URL is set but PostgreSQL is unreachable", () => {
  it("rejects a workspace read with DB_UNAVAILABLE instead of reading the local file", async () => {
    const { getWorkspacePayload } = await loadRepository({ DATABASE_URL: UNREACHABLE_URL });
    await expect(getWorkspacePayload()).rejects.toMatchObject({ code: "DB_UNAVAILABLE" });
  });

  it("rejects an SPP ledger write and leaves the local store untouched", async () => {
    const { addSppLedgerEntry } = await loadRepository({ DATABASE_URL: UNREACHABLE_URL });
    await expect(addSppLedgerEntry(sppInput)).rejects.toMatchObject({
      code: "DB_UNAVAILABLE",
    });
    expect(fs.existsSync(path.join(process.cwd(), STORE_FILE))).toBe(false);
  });

  it("rejects the AI quota read used on every page load", async () => {
    const { getAiQuotaStatus } = await loadRepository({ DATABASE_URL: UNREACHABLE_URL });
    await expect(getAiQuotaStatus("stu-test-1")).rejects.toMatchObject({
      code: "DB_UNAVAILABLE",
    });
  });
});

describe("repository when DATABASE_URL is empty", () => {
  beforeEach(() => {
    delete process.env.DATABASE_URL;
  });

  it("still writes and reads the local JSON store", async () => {
    const { addSppLedgerEntry, listSppLedgerEntries } = await loadRepository({});
    const entry = await addSppLedgerEntry(sppInput);
    const rows = await listSppLedgerEntries();
    expect(rows.some((row) => row.id === entry.id)).toBe(true);
    expect(fs.existsSync(path.join(process.cwd(), STORE_FILE))).toBe(true);
  });
});

describe("SPP ledger idempotency in local mode", () => {
  beforeEach(() => {
    delete process.env.DATABASE_URL;
  });

  it("records a replayed payment with the same Idempotency-Key only once", async () => {
    const repo = await loadRepository({});
    const first = await repo.addSppLedgerEntry(sppInput, "key-payment-0001");
    const replay = await repo.addSppLedgerEntry(sppInput, "key-payment-0001");
    expect(replay.id).toBe(first.id);
    expect(await repo.listSppLedgerEntries()).toHaveLength(1);
  });

  it("records a replayed bulk top-up with the same Idempotency-Key only once", async () => {
    const repo = await loadRepository({});
    const inputs = ["stu-a", "stu-b", "stu-c"].map((studentId) => ({ ...sppInput, studentId }));
    const first = await repo.addSppLedgerEntriesBatch(inputs, "key-topup-0001");
    const replay = await repo.addSppLedgerEntriesBatch(inputs, "key-topup-0001");
    expect(first).toHaveLength(3);
    expect(replay).toHaveLength(0);
    expect(await repo.listSppLedgerEntries()).toHaveLength(3);
  });

  it("keeps recording distinct payments when no key is given", async () => {
    const repo = await loadRepository({});
    const a = await repo.addSppLedgerEntry(sppInput);
    const b = await repo.addSppLedgerEntry(sppInput);
    expect(a.id).not.toBe(b.id);
  });
});

/** 343 distinct placements; only the first 4 FEN fields (board, turn, castling, ep) matter. */
function srsFen(i: number): string {
  const rank = (n: number, piece: string) => `${piece.repeat(1 + n)}${8 - (1 + n)}`;
  const board = [
    rank(i % 7, "p"),
    "8",
    rank(Math.floor(i / 7) % 7, "p"),
    "8",
    rank(Math.floor(i / 49) % 7, "P"),
    "8",
    "8",
    "8",
  ].join("/");
  return `${board} w - - 0 1`;
}

const srsInput = {
  studentId: "stu-test-1",
  sourceType: "curriculum_puzzle" as const,
  sourceLabel: "Puzzle uji",
  theme: "fork" as const,
  fen: "",
  solutionMoves: ["e2e4"],
  orientation: "white" as const,
  hint: "Petunjuk",
  explanation: "Penjelasan",
};

describe("AI quota refund in local mode", () => {
  beforeEach(() => {
    delete process.env.DATABASE_URL;
  });

  it("gives one unit back after a failed provider call", async () => {
    const repo = await loadRepository({});
    await repo.consumeServerAiQuota("stu-test-1", "2026-12-27");
    await repo.consumeServerAiQuota("stu-test-1", "2026-12-27");
    await repo.refundServerAiQuota("stu-test-1", "2026-12-27");
    expect((await repo.getAiQuotaStatus("stu-test-1", "2026-12-27")).used).toBe(1);
  });

  it("never lets the used count go below zero", async () => {
    const repo = await loadRepository({});
    await repo.refundServerAiQuota("stu-test-1", "2026-12-27");
    expect((await repo.getAiQuotaStatus("stu-test-1", "2026-12-27")).used).toBe(0);
  });
});

describe("SRS card limits in local mode", () => {
  beforeEach(() => {
    delete process.env.DATABASE_URL;
  });

  it("rejects the 301st card for a student and keeps the first 300", async () => {
    const repo = await loadRepository({});
    for (let i = 0; i < 300; i++) {
      await repo.upsertSrsCard({ ...srsInput, fen: srsFen(i) });
    }
    await expect(repo.upsertSrsCard({ ...srsInput, fen: srsFen(300) })).rejects.toMatchObject({
      code: "SRS_CARD_LIMIT_REACHED",
    });
    expect(await repo.listSrsCards("stu-test-1")).toHaveLength(300);
  });

  it("re-upserting an existing position does not count against the cap", async () => {
    const repo = await loadRepository({});
    for (let i = 0; i < 300; i++) {
      await repo.upsertSrsCard({ ...srsInput, fen: srsFen(i) });
    }
    const again = await repo.upsertSrsCard({ ...srsInput, fen: srsFen(5) });
    expect(again.id).toBeTruthy();
    expect(await repo.listSrsCards("stu-test-1")).toHaveLength(300);
  });
});

describe("listSppLedgerEntries filters in local mode", () => {
  beforeEach(() => {
    delete process.env.DATABASE_URL;
  });

  it("returns every row in the date range, not just the 500 newest", async () => {
    const repo = await loadRepository({});
    await repo.addSppLedgerEntriesBatch(
      Array.from({ length: 600 }, (_, i) => ({
        ...sppInput,
        studentId: `stu-${i % 10}`,
        paymentDate: i < 50 ? "2025-01-15" : "2026-06-01",
      }))
    );
    const rows = await repo.listSppLedgerEntries({
      fromDate: "2026-01-01",
      toDate: "2026-12-31",
      limit: null,
    });
    expect(rows).toHaveLength(550);
    expect(rows.every((r) => r.paymentDate === "2026-06-01")).toBe(true);
  });

  it("paginates a student's ledger without losing voided rows", async () => {
    const repo = await loadRepository({});
    const voided = await repo.addSppLedgerEntry({ ...sppInput, studentId: "stu-a", paymentDate: "2026-01-01" });
    await repo.addSppLedgerEntry({ ...sppInput, studentId: "stu-a", paymentDate: "2026-01-02" });
    await repo.addSppLedgerEntry({ ...sppInput, studentId: "stu-b", paymentDate: "2026-01-03" });
    await repo.deleteSppLedgerEntry(voided.id, "Admin SSCI");
    const first = await repo.listSppLedgerEntries({ studentId: "stu-a", limit: 1, offset: 0, includeVoided: true });
    const second = await repo.listSppLedgerEntries({ studentId: "stu-a", limit: 1, offset: 1, includeVoided: true });
    expect(first).toHaveLength(1);
    expect(second).toHaveLength(1);
    expect(first[0].paymentDate).toBe("2026-01-02");
    expect(second[0].paymentDate).toBe("2026-01-01");
    expect(second[0].voidedBy).toBe("Admin SSCI");
    expect(first[0].id).not.toBe(second[0].id);
  });

  it("restricts the ledger to the given students", async () => {
    const repo = await loadRepository({});
    await repo.addSppLedgerEntriesBatch([
      { ...sppInput, studentId: "stu-a" },
      { ...sppInput, studentId: "stu-b" },
      { ...sppInput, studentId: "stu-c" },
    ]);
    const rows = await repo.listSppLedgerEntries({ studentIds: ["stu-a", "stu-c"], limit: null });
    expect(rows.map((r) => r.studentId).sort()).toEqual(["stu-a", "stu-c"]);
  });
});

describe("repository in local mode when the store cannot be written", () => {
  it("rejects an SPP payment and rolls the in-memory ledger back", async () => {
    const repo = await loadRepository({});
    blockDataDirectory();
    await expect(repo.addSppLedgerEntry(sppInput)).rejects.toThrow();
    expect(await repo.listSppLedgerEntries()).toHaveLength(0);
  });

  it("rejects an attendance batch and rolls the in-memory records back", async () => {
    const repo = await loadRepository({});
    blockDataDirectory();
    await expect(repo.upsertClassAttendanceBatch(attendanceInput)).rejects.toThrow();
    expect(await repo.listAttendanceRecords()).toHaveLength(0);
  });

  it("rejects a payment deletion and restores the entry when the write fails", async () => {
    const repo = await loadRepository({});
    const entry = await repo.addSppLedgerEntry(sppInput);
    blockStoreRename();
    await expect(repo.deleteSppLedgerEntry(entry.id)).rejects.toThrow();
    expect((await repo.listSppLedgerEntries()).some((row) => row.id === entry.id)).toBe(true);
  });
});

const ply = {
  ply: 1,
  moveNumber: 1,
  color: "w" as const,
  fenBefore: "start",
  fenAfter: "after",
  movePlayedUci: "e2e4",
  movePlayedSan: "e4",
  bestMoveUci: "e2e4",
  bestMoveSan: "e4",
  evalBeforeCp: 0,
  evalAfterCp: 0,
  cpl: 0,
  classification: "best" as const,
  retrySolved: false,
};

function gameInput(studentId: string, opponentName: string) {
  return {
    studentId,
    source: "bot" as const,
    opponentName,
    playerColor: "white" as const,
    result: "win" as const,
    pgn: "1. e4 e5",
    accuracyWhite: 80,
    accuracyBlack: 80,
    playerAccuracy: 80,
    blunderCount: 0,
    mistakeCount: 0,
    inaccuracyCount: 0,
    brilliantCount: 0,
    bestCount: 1,
    plies: [ply],
  };
}

describe("SPP and attendance soft delete in local mode", () => {
  beforeEach(() => {
    delete process.env.DATABASE_URL;
  });

  it("voids a payment, keeps the row, and drops it from the balance", async () => {
    const repo = await loadRepository({});
    const entry = await repo.addSppLedgerEntry(sppInput);
    expect(await repo.deleteSppLedgerEntry(entry.id, "Admin SSCI")).toBe(true);

    const active = await repo.listSppLedgerEntries({ studentId: sppInput.studentId, limit: null });
    expect(active).toHaveLength(0);

    const all = await repo.listSppLedgerEntries({
      studentId: sppInput.studentId,
      limit: null,
      includeVoided: true,
    });
    expect(all).toHaveLength(1);
    expect(all[0]?.voidedAt).toBeTruthy();
    expect(all[0]?.voidedBy).toBe("Admin SSCI");

    const summary = await repo.getStudentSppSummary(sppInput.studentId);
    expect(summary.totalPurchasedSessions).toBe(0);
  });

  it("restores a voided payment so the balance returns", async () => {
    const repo = await loadRepository({});
    const entry = await repo.addSppLedgerEntry(sppInput);
    await repo.deleteSppLedgerEntry(entry.id, "Admin SSCI");
    expect(await repo.restoreSppLedgerEntry(entry.id)).toBe(true);
    expect(await repo.listSppLedgerEntries({ studentId: sppInput.studentId })).toHaveLength(1);
    expect((await repo.getStudentSppSummary(sppInput.studentId)).totalPurchasedSessions).toBe(4);
  });

  it("voids an attendance session and ignores it in the SPP balance", async () => {
    const repo = await loadRepository({});
    await repo.addSppLedgerEntry(sppInput);
    await repo.upsertClassAttendanceBatch(attendanceInput);
    expect(await repo.deleteClassSessionAttendance("cls-a", "2026-12-27", "Admin SSCI")).toBe(1);

    expect(await repo.listAttendanceRecords({ classId: "cls-a", date: "2026-12-27" })).toHaveLength(0);
    const voided = await repo.listAttendanceRecords({
      classId: "cls-a",
      date: "2026-12-27",
      includeVoided: true,
    });
    expect(voided[0]?.voidedAt).toBeTruthy();
    expect(voided[0]?.voidedBy).toBe("Admin SSCI");
    expect((await repo.getStudentSppSummary(sppInput.studentId)).usedPresentSessions).toBe(0);
  });

  it("clears voided_at when the same attendance row is saved again", async () => {
    const repo = await loadRepository({});
    await repo.upsertClassAttendanceBatch(attendanceInput);
    await repo.deleteClassSessionAttendance("cls-a", "2026-12-27", "Admin SSCI");
    await repo.upsertClassAttendanceBatch(attendanceInput);
    const rows = await repo.listAttendanceRecords({ classId: "cls-a", date: "2026-12-27" });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.voidedAt ?? null).toBeNull();
  });
});

describe("attendance session integrity in local mode", () => {
  beforeEach(() => {
    delete process.env.DATABASE_URL;
  });

  it("replaces the whole session so a student left out of the save is no longer active", async () => {
    const repo = await loadRepository({});
    await repo.upsertClassAttendanceBatch({
      ...attendanceInput,
      entries: [
        { studentId: "stu-test-1", status: "present" },
        { studentId: "stu-test-2", status: "present" },
      ],
    });
    await repo.upsertClassAttendanceBatch({
      ...attendanceInput,
      instructorName: "Coach Baru",
      entries: [{ studentId: "stu-test-1", status: "excused" }],
    });
    const active = await repo.listAttendanceRecords({ classId: "cls-a", date: "2026-12-27" });
    expect(active.map((row) => row.studentId)).toEqual(["stu-test-1"]);
    expect(active[0]?.instructorName).toBe("Coach Baru");
    expect(active[0]?.status).toBe("excused");
  });

  it("stores an empty instructor name for a holiday session", async () => {
    const repo = await loadRepository({});
    const saved = await repo.upsertClassAttendanceBatch({
      classId: "cls-a",
      sessionDate: "2026-12-27",
      instructorName: "",
      recordedBy: "Admin Test",
      entries: [{ studentId: "stu-test-1", status: "holiday" }],
    });
    expect(saved[0]?.instructorName).toBe("");
    const summaries = repo.computeInstructorSummaries(
      await repo.listAttendanceRecords({ classId: "cls-a", date: "2026-12-27" })
    );
    expect(summaries.some((row) => row.instructorName === "Libur Kelas")).toBe(false);
  });
});

describe("local retention is per student", () => {
  beforeEach(() => {
    delete process.env.DATABASE_URL;
  });

  it("keeps another student's games when one student fills the per-student cap", async () => {
    const repo = await loadRepository({});
    await repo.saveAnalyzedGame(gameInput("stu-keep", "Lawan"));
    for (let i = 0; i < 151; i++) {
      await repo.saveAnalyzedGame(gameInput("stu-busy", `Lawan ${i}`));
    }
    expect(await repo.listGames("stu-keep")).toHaveLength(1);
    expect((await repo.listGames("stu-busy")).length).toBeLessThanOrEqual(150);
  });

  it("keeps another student's vision sessions when one student fills the cap", async () => {
    const repo = await loadRepository({});
    await repo.saveVisionSession({
      studentId: "stu-keep",
      mode: "coord_sprint",
      durationSec: 30,
      orientation: "white",
      hideLabels: false,
      score: 10,
      attempts: 10,
      accuracyPct: 100,
    });
    for (let i = 0; i < 301; i++) {
      await repo.saveVisionSession({
        studentId: "stu-busy",
        mode: "coord_sprint",
        durationSec: 30,
        orientation: "white",
        hideLabels: false,
        score: 1,
        attempts: 1,
        accuracyPct: 100,
      });
    }
    expect(await repo.listVisionSessions("stu-keep")).toHaveLength(1);
    expect((await repo.listVisionSessions("stu-busy")).length).toBeLessThanOrEqual(300);
  });
});

describe("AI cache bounds in local mode", () => {
  beforeEach(() => {
    delete process.env.DATABASE_URL;
  });

  it("does not grow past the row cap", async () => {
    const repo = await loadRepository({});
    const response = { headline: "h", explanation: "e", tip: "t", provider: "test" };
    for (let i = 0; i < repo.AI_CACHE_MAX_ROWS + 5; i++) {
      await repo.setAiCache(`k-${i}`, "puzzle", "fen", "e2e4", response);
    }
    const stats = await repo.getAiCacheStats();
    expect(stats.totalEntries).toBe(repo.AI_CACHE_MAX_ROWS);
  });

  it("treats an expired row as a miss", async () => {
    const repo = await loadRepository({});
    const response = { headline: "h", explanation: "e", tip: "t", provider: "test" };
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-01T00:00:00.000Z"));
    await repo.setAiCache("expire-me", "puzzle", "fen", "e2e4", response);
    vi.setSystemTime(new Date("2027-02-01T00:00:00.000Z"));
    expect(await repo.getAiCache("expire-me")).toBeNull();
    vi.useRealTimers();
  });

  it("reports totals from every row, not a 50-row sample", async () => {
    const repo = await loadRepository({});
    const response = { headline: "h", explanation: "e", tip: "t", provider: "test" };
    for (let i = 0; i < 60; i++) {
      const key = `stat-${i}`;
      await repo.setAiCache(key, "puzzle", "fen", "e2e4", response);
      await repo.getAiCache(key);
    }
    const stats = await repo.getAiCacheStats();
    expect(stats.totalEntries).toBe(60);
    expect(stats.totalHits).toBe(60);
  });
});

