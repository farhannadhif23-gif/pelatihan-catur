import { describe, expect, it } from "vitest";
import { percentile, summarize, type LoadSample } from "./load-report.mjs";

describe("percentile", () => {
  it("returns 0 for an empty sample set", () => {
    expect(percentile([], 50)).toBe(0);
  });

  it("returns the only value for a single sample", () => {
    expect(percentile([42], 95)).toBe(42);
  });

  it("interpolates linearly between the neighbouring sorted values", () => {
    // rank = (5 - 1) * 0.5 = 2 -> exactly the third value of [10, 20, 30, 40, 50]
    expect(percentile([50, 10, 40, 20, 30], 50)).toBe(30);
    // rank = 4 * 0.95 = 3.8 -> 40 + 0.8 * (50 - 40)
    expect(percentile([10, 20, 30, 40, 50], 95)).toBe(48);
  });

  it("clamps to the smallest and largest values", () => {
    expect(percentile([3, 1, 2], 0)).toBe(1);
    expect(percentile([3, 1, 2], 100)).toBe(3);
  });

  it("reads an unsorted list without mutating it", () => {
    const values = [9, 1, 5];
    expect(percentile(values, 50)).toBe(5);
    expect(values).toEqual([9, 1, 5]);
  });
});

describe("summarize", () => {
  const sample = (status: number, ms: number): LoadSample => ({ status, ms, ok: status === 200 });

  it("reports count, latency percentiles, failure rate and a status histogram", () => {
    const samples = [
      sample(200, 100),
      sample(200, 300),
      sample(200, 200),
      sample(503, 900),
      sample(200, 400),
    ];
    const report = summarize(samples);
    expect(report.count).toBe(5);
    expect(report.failureRate).toBeCloseTo(0.2);
    expect(report.statuses).toEqual({ "200": 4, "503": 1 });
    // Sorted latencies [100, 200, 300, 400, 900]: p50 rank 2 -> 300.  p95 rank 3.8 -> 400 + 0.8 * 500.
    expect(report.p50Ms).toBe(300);
    expect(report.p95Ms).toBe(800);
    expect(report.maxMs).toBe(900);
  });

  it("treats an empty run as zero everything rather than dividing by zero", () => {
    expect(summarize([])).toEqual({
      count: 0,
      p50Ms: 0,
      p95Ms: 0,
      maxMs: 0,
      failureRate: 0,
      statuses: {},
    });
  });
});
