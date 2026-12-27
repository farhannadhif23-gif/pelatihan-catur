import { describe, expect, it } from "vitest";
import { consumeRateLimit, resetRateLimitForTests } from "./rate-limit";

describe("consumeRateLimit", () => {
  it("allows up to the limit inside the window and then refuses", () => {
    resetRateLimitForTests();
    const now = 1_000_000;
    for (let i = 0; i < 30; i++) {
      expect(consumeRateLimit("sync:stu-1", 30, 60_000, now + i)).toBe(true);
    }
    expect(consumeRateLimit("sync:stu-1", 30, 60_000, now + 30)).toBe(false);
  });

  it("opens a new window after the previous one expires", () => {
    resetRateLimitForTests();
    expect(consumeRateLimit("games:stu-1", 2, 1_000, 5_000)).toBe(true);
    expect(consumeRateLimit("games:stu-1", 2, 1_000, 5_100)).toBe(true);
    expect(consumeRateLimit("games:stu-1", 2, 1_000, 5_200)).toBe(false);
    expect(consumeRateLimit("games:stu-1", 2, 1_000, 6_001)).toBe(true);
  });

  it("tracks keys independently", () => {
    resetRateLimitForTests();
    expect(consumeRateLimit("sync:a", 1, 60_000, 10)).toBe(true);
    expect(consumeRateLimit("sync:b", 1, 60_000, 10)).toBe(true);
    expect(consumeRateLimit("sync:a", 1, 60_000, 11)).toBe(false);
  });
});
