import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createPausableClock,
  createTimeoutTracker,
  drainInSlices,
  yieldToMacrotask,
} from "./main-thread";

describe("yieldToMacrotask", () => {
  it("does not resolve synchronously or inside the microtask queue", async () => {
    let resolved = false;
    const pending = yieldToMacrotask().then(() => {
      resolved = true;
    });
    await Promise.resolve();
    expect(resolved).toBe(false);
    await pending;
    expect(resolved).toBe(true);
  });

  it("falls back to setTimeout when MessageChannel is unavailable", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("MessageChannel", undefined);
    try {
      let resolved = false;
      const pending = yieldToMacrotask().then(() => {
        resolved = true;
      });
      await Promise.resolve();
      expect(resolved).toBe(false);
      vi.advanceTimersByTime(0);
      await pending;
      expect(resolved).toBe(true);
    } finally {
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });
});

describe("drainInSlices", () => {
  /** A generator that logs each of its N steps and counts them through `steps` before returning 42. */
  function scripted(total: number, log: string[], steps: { count: number }) {
    return function* () {
      for (let i = 1; i <= total; i++) {
        log.push(`step${i}`);
        steps.count = i;
        yield;
      }
      return 42;
    };
  }

  function loggingYield(log: string[]) {
    return async () => {
      log.push("yield");
    };
  }

  it("yields once up front, then drains every step and returns the generator value", async () => {
    const log: string[] = [];
    const result = await drainInSlices(scripted(3, log, { count: 0 })(), {
      now: () => 0,
      yieldFn: loggingYield(log),
    });
    expect(result).toBe(42);
    expect(log).toEqual(["yield", "step1", "step2", "step3"]);
  });

  it("keeps stepping inside one slice until the budget is used, then yields", async () => {
    const log: string[] = [];
    const steps = { count: 0 };
    // The fake clock advances 4 ms per step, so an 8 ms budget allows exactly two steps per slice.
    const result = await drainInSlices(scripted(7, log, steps)(), {
      budgetMs: 8,
      now: () => steps.count * 4,
      yieldFn: loggingYield(log),
    });
    expect(result).toBe(42);
    expect(log).toEqual([
      "yield",
      "step1",
      "step2",
      "yield",
      "step3",
      "step4",
      "yield",
      "step5",
      "step6",
      "yield",
      "step7",
    ]);
  });

  it("resolves null without running a single step when already aborted", async () => {
    const controller = new AbortController();
    controller.abort();
    const log: string[] = [];
    const steps = { count: 0 };
    const result = await drainInSlices(scripted(5, log, steps)(), {
      signal: controller.signal,
      now: () => 0,
      yieldFn: loggingYield(log),
    });
    expect(result).toBeNull();
    expect(log).toEqual([]);
    expect(steps.count).toBe(0);
  });

  it("stops stepping once the signal is aborted between slices", async () => {
    const log: string[] = [];
    const steps = { count: 0 };
    const controller = new AbortController();
    let yields = 0;
    const result = await drainInSlices(scripted(5, log, steps)(), {
      signal: controller.signal,
      // A zero budget forces a yield after every step; the second yield is where the view unmounts.
      budgetMs: 0,
      now: () => 0,
      yieldFn: async () => {
        yields += 1;
        log.push(`yield${yields}`);
        if (yields === 2) controller.abort();
      },
    });
    expect(result).toBeNull();
    expect(log).toEqual(["yield1", "step1", "yield2"]);
    expect(steps.count).toBe(1);
  });

  it("uses real timers and still completes when no dependencies are injected", async () => {
    function* three() {
      yield;
      yield;
      yield;
      return "done";
    }
    expect(await drainInSlices(three())).toBe("done");
  });
});

describe("createPausableClock", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("ticks once per interval after start and never again after stop", () => {
    const onTick = vi.fn();
    const clock = createPausableClock(onTick, { intervalMs: 1000 });
    clock.start();
    vi.advanceTimersByTime(3000);
    expect(onTick).toHaveBeenCalledTimes(3);
    clock.stop();
    vi.advanceTimersByTime(5000);
    expect(onTick).toHaveBeenCalledTimes(3);
  });

  it("treats a repeated start as one interval (no double ticks)", () => {
    const onTick = vi.fn();
    const clock = createPausableClock(onTick, { intervalMs: 1000 });
    clock.start();
    clock.start();
    vi.advanceTimersByTime(2000);
    expect(onTick).toHaveBeenCalledTimes(2);
  });

  it("does not tick while hidden at start and begins once the page is visible", () => {
    let hidden = true;
    const onTick = vi.fn();
    const clock = createPausableClock(onTick, { intervalMs: 1000, isHidden: () => hidden });
    clock.start();
    vi.advanceTimersByTime(5000);
    expect(onTick).not.toHaveBeenCalled();
    hidden = false;
    clock.syncVisibility();
    vi.advanceTimersByTime(2000);
    expect(onTick).toHaveBeenCalledTimes(2);
  });

  it("pauses when the page is hidden mid-run and resumes with a full interval", () => {
    let hidden = false;
    const onTick = vi.fn();
    const clock = createPausableClock(onTick, { intervalMs: 1000, isHidden: () => hidden });
    clock.start();
    vi.advanceTimersByTime(1000);
    expect(onTick).toHaveBeenCalledTimes(1);
    hidden = true;
    clock.syncVisibility();
    vi.advanceTimersByTime(10_000);
    expect(onTick).toHaveBeenCalledTimes(1);
    hidden = false;
    clock.syncVisibility();
    // A fresh interval: the 500 ms already elapsed before hiding do not count.
    vi.advanceTimersByTime(999);
    expect(onTick).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    expect(onTick).toHaveBeenCalledTimes(2);
  });

  it("stays stopped after stop() even when the page becomes visible again", () => {
    let hidden = true;
    const onTick = vi.fn();
    const clock = createPausableClock(onTick, { intervalMs: 1000, isHidden: () => hidden });
    clock.start();
    clock.stop();
    hidden = false;
    clock.syncVisibility();
    vi.advanceTimersByTime(5000);
    expect(onTick).not.toHaveBeenCalled();
  });

  it("ignores visibility syncs that find the page visible while already running", () => {
    const hidden = false;
    const onTick = vi.fn();
    const clock = createPausableClock(onTick, { intervalMs: 1000, isHidden: () => hidden });
    clock.start();
    // A restart here would move the first tick to 1500 ms.
    vi.advanceTimersByTime(500);
    clock.syncVisibility();
    clock.syncVisibility();
    vi.advanceTimersByTime(500);
    expect(onTick).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1000);
    expect(onTick).toHaveBeenCalledTimes(2);
  });
});

describe("createTimeoutTracker", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("runs tracked callbacks after their delay", () => {
    const tracker = createTimeoutTracker();
    const runs: string[] = [];
    tracker.set(() => runs.push("fast"), 200);
    tracker.set(() => runs.push("slow"), 500);
    vi.advanceTimersByTime(200);
    expect(runs).toEqual(["fast"]);
    vi.advanceTimersByTime(300);
    expect(runs).toEqual(["fast", "slow"]);
  });

  it("clearAll cancels every pending callback (the unmount case)", () => {
    const tracker = createTimeoutTracker();
    const runs: string[] = [];
    tracker.set(() => runs.push("a"), 100);
    tracker.set(() => runs.push("b"), 240);
    tracker.set(() => runs.push("c"), 650);
    vi.advanceTimersByTime(50);
    tracker.clearAll();
    vi.advanceTimersByTime(5000);
    expect(runs).toEqual([]);
  });

  it("forgets fired callbacks and keeps working after clearAll", () => {
    const tracker = createTimeoutTracker();
    const runs: string[] = [];
    tracker.set(() => runs.push("a"), 100);
    vi.advanceTimersByTime(100);
    tracker.clearAll();
    tracker.set(() => runs.push("b"), 100);
    vi.advanceTimersByTime(100);
    expect(runs).toEqual(["a", "b"]);
    expect(tracker.pendingCount).toBe(0);
  });

  it("exposes how many callbacks are pending", () => {
    const tracker = createTimeoutTracker();
    expect(tracker.pendingCount).toBe(0);
    tracker.set(() => {}, 100);
    tracker.set(() => {}, 100);
    expect(tracker.pendingCount).toBe(2);
    vi.advanceTimersByTime(100);
    expect(tracker.pendingCount).toBe(0);
  });
});
