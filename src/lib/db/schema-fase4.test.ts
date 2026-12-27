import { describe, expect, it } from "vitest";
import {
  ssciAiCache,
  ssciAttendance,
  ssciGames,
  ssciSppLedger,
  ssciSrsCards,
  ssciUsers,
} from "./schema";

describe("Fase 4 schema", () => {
  it("stores SPP and attendance voids instead of deleting the row", () => {
    expect(ssciSppLedger.voidedAt).toBeDefined();
    expect(ssciSppLedger.voidedBy).toBeDefined();
    expect(ssciAttendance.voidedAt).toBeDefined();
    expect(ssciAttendance.voidedBy).toBeDefined();
  });

  it("gives AI cache rows an expiry", () => {
    expect(ssciAiCache.expiresAt).toBeDefined();
  });

  it("stores timestamps with a time zone", () => {
    const tz = (column: unknown) =>
      Boolean((column as { withTimezone?: boolean }).withTimezone);
    expect(tz(ssciUsers.createdAt)).toBe(true);
    expect(tz(ssciGames.createdAt)).toBe(true);
    expect(tz(ssciSrsCards.lastReviewedAt)).toBe(true);
    expect(tz(ssciSrsCards.nextReviewAt)).toBe(true);
    expect(tz(ssciAiCache.lastUsedAt)).toBe(true);
    expect(tz(ssciAttendance.updatedAt)).toBe(true);
    expect(tz(ssciSppLedger.createdAt)).toBe(true);
  });
});
