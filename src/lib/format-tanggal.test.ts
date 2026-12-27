import { describe, expect, it } from "vitest";
import { formatTanggalId } from "./format-tanggal";

describe("formatTanggalId", () => {
  it("formats a calendar ISO date in Indonesian", () => {
    expect(formatTanggalId("2026-12-27")).toBe("27 Desember 2026");
  });

  it("converts a UTC timestamp to the WIB calendar date", () => {
    expect(formatTanggalId("2026-12-27T20:00:00.000Z")).toBe("28 Desember 2026");
  });

  it("keeps a WIB evening timestamp on the same calendar day", () => {
    expect(formatTanggalId("2026-12-27T10:00:00.000Z")).toBe("27 Desember 2026");
  });

  it("returns an em dash for empty input", () => {
    expect(formatTanggalId("")).toBe("—");
    expect(formatTanggalId(null)).toBe("—");
  });
});
