import { describe, expect, it } from "vitest";
import { cellText, isExportRangeAllowed, sumRecordedIncome } from "./excel-recap";

describe("sumRecordedIncome", () => {
  it("counts only top-ups, never negative corrections", () => {
    expect(
      sumRecordedIncome([
        { amountIdr: 400_000, deltaSessions: 4 },
        { amountIdr: 0, deltaSessions: -2 },
        { amountIdr: 800_000, deltaSessions: 8 },
      ])
    ).toBe(1_200_000);
  });

  it("treats a missing amount as zero", () => {
    expect(sumRecordedIncome([{ amountIdr: null, deltaSessions: 4 }])).toBe(0);
  });
});

describe("isExportRangeAllowed", () => {
  it("allows a range of up to one year", () => {
    expect(isExportRangeAllowed("2026-01-01", "2026-12-31")).toBe(true);
    expect(isExportRangeAllowed("2025-01-01", "2026-01-01")).toBe(true);
  });

  it("rejects a range longer than one year", () => {
    expect(isExportRangeAllowed("2025-01-01", "2026-01-02")).toBe(false);
  });

  it("allows open-ended ranges", () => {
    expect(isExportRangeAllowed(undefined, undefined)).toBe(true);
    expect(isExportRangeAllowed("2026-01-01", undefined)).toBe(true);
    expect(isExportRangeAllowed(undefined, "2026-01-01")).toBe(true);
  });
});

describe("cellText", () => {
  it("uses the placeholder untouched when the note is empty", () => {
    expect(cellText(null)).toBe("-");
    expect(cellText(undefined)).toBe("-");
    expect(cellText("")).toBe("-");
  });

  it("escapes a leading equals sign in user text", () => {
    expect(cellText("=cmd")).toBe("'=cmd");
  });

  it("returns ordinary user text as is", () => {
    expect(cellText("Hadir tepat waktu")).toBe("Hadir tepat waktu");
  });
});
