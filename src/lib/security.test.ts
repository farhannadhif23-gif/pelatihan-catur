import { describe, expect, it } from "vitest";
import {
  addDaysToIsoDate,
  isCalendarDateOnOrBeforeTodayWib,
  randomId,
  sanitizeCsvCell,
} from "./security";

describe("addDaysToIsoDate", () => {
  it("adds days across a year boundary", () => {
    expect(addDaysToIsoDate("2026-12-27", 7)).toBe("2027-01-03");
  });

  it("adds days across a non-leap February", () => {
    expect(addDaysToIsoDate("2026-02-28", 1)).toBe("2026-03-01");
  });

  it("adds days across a leap February", () => {
    expect(addDaysToIsoDate("2024-02-28", 1)).toBe("2024-02-29");
  });

  it("returns the same date for zero days", () => {
    expect(addDaysToIsoDate("2026-12-27", 0)).toBe("2026-12-27");
  });
});

describe("sanitizeCsvCell", () => {
  it("keeps negative numbers numeric so Excel can sum them", () => {
    expect(sanitizeCsvCell(-1)).toBe('"-1"');
    expect(sanitizeCsvCell(-12)).toBe('"-12"');
  });

  it("keeps zero and positive numbers unchanged", () => {
    expect(sanitizeCsvCell(0)).toBe('"0"');
    expect(sanitizeCsvCell(8)).toBe('"8"');
  });

  it("escapes formula-leading strings", () => {
    expect(sanitizeCsvCell("=1+1")).toBe('"\'=1+1"');
    expect(sanitizeCsvCell("-cmd")).toBe('"\'-cmd"');
    expect(sanitizeCsvCell("@sum")).toBe('"\'@sum"');
    expect(sanitizeCsvCell("+1")).toBe("\"'+1\"");
  });

  it("escapes double quotes", () => {
    expect(sanitizeCsvCell('a"b')).toBe('"a""b"');
  });

  it("renders empty values as an empty quoted cell", () => {
    expect(sanitizeCsvCell(null)).toBe('""');
    expect(sanitizeCsvCell(undefined)).toBe('""');
  });
});

describe("isCalendarDateOnOrBeforeTodayWib", () => {
  it("accepts today and yesterday in WIB and rejects tomorrow", () => {
    const now = new Date("2026-12-27T10:00:00.000Z"); // 17:00 WIB
    expect(isCalendarDateOnOrBeforeTodayWib("2026-12-27", now)).toBe(true);
    expect(isCalendarDateOnOrBeforeTodayWib("2026-12-26", now)).toBe(true);
    expect(isCalendarDateOnOrBeforeTodayWib("2026-12-28", now)).toBe(false);
  });

  it("rejects a malformed date", () => {
    expect(isCalendarDateOnOrBeforeTodayWib("27-12-2026")).toBe(false);
    expect(isCalendarDateOnOrBeforeTodayWib("2026-02-31")).toBe(false);
  });
});

describe("randomId", () => {
  it("returns distinct ids on repeated calls", () => {
    expect(randomId()).not.toBe(randomId());
  });

  it("still works where crypto.randomUUID is unavailable (plain-HTTP origins)", () => {
    Object.defineProperty(crypto, "randomUUID", {
      value: undefined,
      configurable: true,
      writable: true,
    });
    try {
      expect(randomId()).toMatch(/^[a-z0-9-]{16,80}$/i);
    } finally {
      delete (crypto as { randomUUID?: unknown }).randomUUID;
    }
  });
});
