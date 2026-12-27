import { describe, expect, it } from "vitest";
import { computeNextSrsState, computeSppSummaryFromData } from "./repository";
import type { AttendanceRecord, AttendanceStatus, SppLedgerEntry } from "@/types/ssci";

const att = (status: AttendanceStatus, sessionDate: string) =>
  ({
    id: `att:${sessionDate}`,
    classId: "cls-a",
    studentId: "stu-1",
    sessionDate,
    status,
    sppDeducted: status === "present" || status === "absent" ? 1 : 0,
    instructorName: "Coach",
    recordedBy: "Admin",
    note: "",
    updatedAt: sessionDate,
  }) as AttendanceRecord;

const led = (deltaSessions: number, paymentDate: string) =>
  ({
    id: `spp:${paymentDate}:${deltaSessions}`,
    studentId: "stu-1",
    deltaSessions,
    amountIdr: null,
    paymentDate,
    note: "",
    recordedBy: "Admin",
    createdAt: paymentDate,
  }) as SppLedgerEntry;

describe("computeSppSummaryFromData", () => {
  it("remaining = purchased minus present and absent; excused and holiday are free", () => {
    const summary = computeSppSummaryFromData(
      "stu-1",
      [
        att("present", "2026-12-01"),
        att("absent", "2026-12-02"),
        att("excused", "2026-12-03"),
        att("holiday", "2026-12-04"),
      ],
      [led(4, "2026-11-01")]
    );
    expect(summary).toMatchObject({
      totalPurchasedSessions: 4,
      usedPresentSessions: 1,
      usedAbsentSessions: 1,
      excusedSessions: 1,
      holidaySessions: 1,
      totalDeductedSessions: 2,
      remainingSessions: 2,
      quotaState: "ok",
      lastAttendanceDate: "2026-12-04",
      lastAttendanceStatus: "holiday",
      lastTopUpDate: "2026-11-01",
    });
  });

  it("ignores voided attendance and ledger rows", () => {
    const summary = computeSppSummaryFromData(
      "stu-1",
      [
        { ...att("present", "2026-12-01"), voidedAt: "2026-12-02T00:00:00.000Z" },
        att("present", "2026-12-03"),
      ],
      [
        { ...led(4, "2026-11-01"), voidedAt: "2026-11-02T00:00:00.000Z" },
        led(2, "2026-11-08"),
      ]
    );
    expect(summary.totalPurchasedSessions).toBe(2);
    expect(summary.usedPresentSessions).toBe(1);
    expect(summary.remainingSessions).toBe(1);
  });

  it("a negative correction lowers the balance and can push it into arrears", () => {
    const summary = computeSppSummaryFromData(
      "stu-1",
      [att("present", "2026-12-01")],
      [led(2, "2026-11-01"), led(-2, "2026-11-05")]
    );
    expect(summary.remainingSessions).toBe(-1);
    expect(summary.quotaState).toBe("arrears");
  });

  it.each([
    [1, "low"],
    [0, "empty"],
  ] as const)("a remaining balance of %i is reported as %s", (remaining, state) => {
    const summary = computeSppSummaryFromData(
      "stu-1",
      [att("present", "2026-12-01")],
      [led(remaining + 1, "2026-11-01")]
    );
    expect(summary.remainingSessions).toBe(remaining);
    expect(summary.quotaState).toBe(state);
  });

  it("ignores other students' rows", () => {
    const otherAtt = { ...att("present", "2026-12-01"), studentId: "stu-2" };
    const otherLed = { ...led(5, "2026-11-01"), studentId: "stu-2" };
    const summary = computeSppSummaryFromData("stu-1", [att("present", "2026-12-01"), otherAtt], [
      led(4, "2026-11-01"),
      otherLed,
    ]);
    expect(summary).toMatchObject({ totalPurchasedSessions: 4, usedPresentSessions: 1 });
  });
});

describe("computeNextSrsState", () => {
  const now = new Date("2026-12-27T10:00:00Z");

  it("a clean pass advances the stage", () => {
    expect(computeNextSrsState({ stage: 1, cleanStreak: 0, status: "learning" }, true, false, now))
      .toMatchObject({ stage: 2, cleanStreak: 1, status: "learning" });
  });

  it("two clean passes in a row mark the card mastered", () => {
    expect(computeNextSrsState({ stage: 2, cleanStreak: 1, status: "learning" }, true, false, now))
      .toMatchObject({ stage: 3, cleanStreak: 2, status: "mastered" });
  });

  it("using a hint counts as a fail", () => {
    expect(computeNextSrsState({ stage: 3, cleanStreak: 2, status: "mastered" }, true, true, now))
      .toMatchObject({ stage: 2, cleanStreak: 0, status: "learning" });
  });

  it("a fail drops a stage-2 card back to stage 1", () => {
    expect(computeNextSrsState({ stage: 2, cleanStreak: 0, status: "learning" }, false, false, now))
      .toMatchObject({ stage: 1, cleanStreak: 0, status: "learning" });
  });

  it("schedules the next review from the new stage's interval", () => {
    expect(
      computeNextSrsState({ stage: 1, cleanStreak: 0, status: "learning" }, true, false, now)
        .nextReviewAt
    ).toBe("2026-12-30T10:00:00.000Z");
  });
});
