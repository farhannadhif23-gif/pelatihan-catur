import { describe, expect, it } from "vitest";
import { computeUpdatedStreak } from "./security";

const TODAY = "2026-12-27";

describe("computeUpdatedStreak", () => {
  it("starts a streak on the first active day", () => {
    expect(
      computeUpdatedStreak({ currentStreak: 0, streakFreezeLeft: 2, todayIso: TODAY })
    ).toMatchObject({ streak: 1, streakFreezeLeft: 2, lastActiveDate: TODAY });
  });

  it("does not increase the streak twice on the same day", () => {
    expect(
      computeUpdatedStreak({
        currentStreak: 5,
        streakFreezeLeft: 2,
        lastActiveDate: TODAY,
        todayIso: TODAY,
      }).streak
    ).toBe(5);
  });

  it("increases the streak on the next consecutive day", () => {
    expect(
      computeUpdatedStreak({
        currentStreak: 5,
        streakFreezeLeft: 2,
        lastActiveDate: "2026-12-26",
        todayIso: TODAY,
      })
    ).toMatchObject({ streak: 6, streakFreezeLeft: 2, freezeUsed: false });
  });

  it("spends a freeze to survive exactly one missed day", () => {
    expect(
      computeUpdatedStreak({
        currentStreak: 5,
        streakFreezeLeft: 2,
        lastActiveDate: "2026-12-25",
        todayIso: TODAY,
      })
    ).toMatchObject({ streak: 6, streakFreezeLeft: 1, freezeUsed: true });
  });

  it("resets the streak after one missed day when no freeze is left", () => {
    expect(
      computeUpdatedStreak({
        currentStreak: 5,
        streakFreezeLeft: 0,
        lastActiveDate: "2026-12-25",
        todayIso: TODAY,
      })
    ).toMatchObject({ streak: 1, streakFreezeLeft: 0, freezeUsed: false });
  });

  it("resets the streak after more than one missed day without spending a freeze", () => {
    expect(
      computeUpdatedStreak({
        currentStreak: 5,
        streakFreezeLeft: 2,
        lastActiveDate: "2026-12-22",
        todayIso: TODAY,
      })
    ).toMatchObject({ streak: 1, streakFreezeLeft: 2, freezeUsed: false });
  });
});
