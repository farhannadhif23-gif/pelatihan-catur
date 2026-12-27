import { describe, expect, it } from "vitest";
import { cellText } from "./excel-recap";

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
