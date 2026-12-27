/**
 * Statistics for the sync load test (scripts/load-sync.mjs). Percentiles use linear
 * interpolation between the neighbouring sorted values (numpy's default), so p95 of a small
 * run is not simply the second-slowest request.
 *
 * Plain JavaScript on purpose: the load script imports it at runtime under Node, without a
 * TypeScript loader. Covered by load-report.test.ts.
 */

/**
 * @typedef {Object} LoadSample
 * @property {number} status   HTTP status, or 0 when the request never got a response.
 * @property {number} ms
 * @property {boolean} ok
 */

/**
 * @typedef {Object} LoadReport
 * @property {number} count
 * @property {number} p50Ms
 * @property {number} p95Ms
 * @property {number} maxMs
 * @property {number} failureRate   Share of samples that failed, 0..1.
 * @property {Record<string, number>} statuses   Histogram: status code -> count.
 */

/**
 * @param {number[]} values
 * @param {number} p   Percentile, 0..100 (clamped).
 * @returns {number}
 */
export function percentile(values, p) {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = (sorted.length - 1) * (Math.min(Math.max(p, 0), 100) / 100);
  const lower = Math.floor(rank);
  const upper = Math.min(lower + 1, sorted.length - 1);
  return sorted[lower] + (sorted[upper] - sorted[lower]) * (rank - lower);
}

/**
 * @param {LoadSample[]} samples
 * @returns {LoadReport}
 */
export function summarize(samples) {
  const latencies = samples.map((sample) => sample.ms);
  /** @type {Record<string, number>} */
  const statuses = {};
  for (const sample of samples) {
    const key = String(sample.status);
    statuses[key] = (statuses[key] ?? 0) + 1;
  }
  const failures = samples.filter((sample) => !sample.ok).length;
  return {
    count: samples.length,
    p50Ms: Math.round(percentile(latencies, 50)),
    p95Ms: Math.round(percentile(latencies, 95)),
    maxMs: samples.length ? Math.round(Math.max(...latencies)) : 0,
    failureRate: samples.length ? failures / samples.length : 0,
    statuses,
  };
}
