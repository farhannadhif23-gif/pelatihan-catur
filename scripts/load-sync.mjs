#!/usr/bin/env node
/**
 * Load test for the workspace sync lock (PRD F2-19).
 *
 * Fires N concurrent `POST /api/state/sync` requests that carry the staff workspace and prints
 * the p50 / p95 latency and the failure rate. Every request locks and rewrites the single
 * workspace row, so the p95 is the queue time a student would wait at peak — the number the
 * F4-1 decision (splitting the workspace blob) depends on.
 *
 * Usage:
 *   SSCI_USERNAME=<staff email> SSCI_PASSWORD=<password> \
 *     node scripts/load-sync.mjs [--url http://localhost:3000] [--requests 30] [--students 100] [--write]
 *
 *   SSCI_SESSION_COOKIE=<raw ssci_session value> can replace the username/password pair.
 *
 * Safety: without `--write` nothing is sent except one login and one read (dry run). With
 * `--write` the script POSTS the workspace back to the target, so point it at a scratch build or
 * database, never at a live school. Posting the snapshot unchanged is idempotent; when the real
 * workspace has fewer students than requested, synthetic students are appended to reach the
 * target size and the original student list is restored afterwards (skip with `--no-restore`).
 */

import { summarize } from "../src/lib/load-report.mjs";

const COOKIE_NAME = "ssci_session";
// The keys the server merges from a staff patch (repository.mergeStaffWorkspaceUpdate).
const PATCH_KEYS = [
  "lessons",
  "puzzles",
  "archivedLessonIds",
  "archivedPuzzleIds",
  "assignments",
  "classes",
  "coaches",
  "globalAiDailyLimit",
  "auditLogs",
];

function parseArgs(argv) {
  const options = { url: "http://localhost:3000", requests: 30, students: 100, write: false, restore: true };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const value = () => {
      const next = argv[++i];
      if (next === undefined) throw new Error(`Nilai untuk ${arg} tidak ada.`);
      return next;
    };
    if (arg === "--url") options.url = value().replace(/\/+$/, "");
    else if (arg === "--requests") options.requests = Number(value());
    else if (arg === "--students") options.students = Number(value());
    else if (arg === "--write") options.write = true;
    else if (arg === "--no-restore") options.restore = false;
    else if (arg === "--help" || arg === "-h") options.help = true;
    else throw new Error(`Argumen tidak dikenal: ${arg}`);
  }
  if (!Number.isInteger(options.requests) || options.requests < 1 || options.requests > 500) {
    throw new Error("--requests harus berupa angka 1..500.");
  }
  if (!Number.isInteger(options.students) || options.students < 1 || options.students > 2000) {
    throw new Error("--students harus berupa angka 1..2000.");
  }
  return options;
}

async function safeText(res) {
  try {
    return (await res.text()).slice(0, 200);
  } catch {
    return "";
  }
}

function sameOriginHeaders(baseUrl) {
  return {
    "content-type": "application/json",
    origin: baseUrl,
    "sec-fetch-site": "same-origin",
  };
}

/** Logs in through the real endpoint and returns the `ssci_session` pair for the Cookie header. */
async function login(baseUrl, username, password) {
  const res = await fetch(new URL("/api/auth/login", baseUrl), {
    method: "POST",
    headers: sameOriginHeaders(baseUrl),
    body: JSON.stringify({ username, password, rememberMe: false }),
  });
  if (!res.ok) throw new Error(`Login gagal (HTTP ${res.status}). ${await safeText(res)}`);
  const setCookie = typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [];
  const session = setCookie.map((cookie) => cookie.split(";")[0]).find((c) => c.startsWith(`${COOKIE_NAME}=`));
  if (!session) throw new Error("Login berhasil tetapi cookie sesi tidak diterima.");
  return session;
}

function resolveCookie(baseUrl) {
  if (process.env.SSCI_SESSION_COOKIE) return Promise.resolve(`${COOKIE_NAME}=${process.env.SSCI_SESSION_COOKIE}`);
  const { SSCI_USERNAME: username, SSCI_PASSWORD: password } = process.env;
  if (!username || !password) {
    throw new Error(
      "Kredensial tidak ada. Set SSCI_USERNAME dan SSCI_PASSWORD (akun staf), atau SSCI_SESSION_COOKIE."
    );
  }
  return login(baseUrl, username, password);
}

async function fetchSnapshot(baseUrl, cookie) {
  const res = await fetch(new URL("/api/state/sync", baseUrl), {
    headers: { cookie, "sec-fetch-site": "same-origin" },
  });
  if (!res.ok) throw new Error(`Membaca snapshot gagal (HTTP ${res.status}). ${await safeText(res)}`);
  return res.json();
}

/** The part of the snapshot the server would write back, plus the student list it replaces. */
function buildPatch(snapshot, targetStudents) {
  if (!Array.isArray(snapshot.students)) {
    throw new Error("Snapshot tidak memuat daftar siswa; akun ini bukan akun staf.");
  }
  const patch = {};
  for (const key of PATCH_KEYS) {
    if (snapshot[key] !== undefined) patch[key] = snapshot[key];
  }
  const real = snapshot.students;
  // Padding needs a real record to clone; an empty workspace is measured as it is.
  const syntheticCount = real.length > 0 ? Math.max(0, targetStudents - real.length) : 0;
  const template = real[0];
  patch.students = syntheticCount
    ? [
        ...real,
        ...Array.from({ length: syntheticCount }, (_, i) => ({
          ...structuredClone(template),
          id: `loadtest-stu-${i + 1}`,
          name: `Load Test ${i + 1}`,
        })),
      ]
    : real;
  return { patch, realCount: real.length, syntheticCount };
}

async function postSync(baseUrl, cookie, workspace) {
  const started = performance.now();
  try {
    const res = await fetch(new URL("/api/state/sync", baseUrl), {
      method: "POST",
      headers: { ...sameOriginHeaders(baseUrl), cookie },
      body: JSON.stringify({ scope: "staff_workspace", workspace }),
    });
    await res.arrayBuffer();
    return { status: res.status, ms: performance.now() - started, ok: res.status === 200 };
  } catch (error) {
    return { status: 0, ms: performance.now() - started, ok: false, error: error.message };
  }
}

function formatMs(value) {
  return `${Math.round(value).toLocaleString("en-US")} ms`;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    console.log(
      [
        "Pemakaian: node scripts/load-sync.mjs [--url URL] [--requests N] [--students N] [--write] [--no-restore]",
        "",
        "Tanpa --write skrip hanya mencoba login dan mencetak rencana (tidak ada penulisan).",
      ].join("\n")
    );
    return;
  }

  const cookie = await resolveCookie(options.url);
  const snapshot = await fetchSnapshot(options.url, cookie);
  const { patch, realCount, syntheticCount } = buildPatch(snapshot, options.students);
  const body = JSON.stringify({ scope: "staff_workspace", workspace: patch });
  const kb = (Buffer.byteLength(body) / 1024).toFixed(1);

  console.log(`Target        ${options.url}`);
  console.log(`Permintaan    ${options.requests} x POST /api/state/sync bersamaan`);
  console.log(
    `Blob          ${patch.students.length} siswa (${realCount} asli${syntheticCount ? `, ${syntheticCount} sintetis` : ""}), ${kb} KB`
  );
  if (syntheticCount === 0 && realCount < options.students) {
    console.log(`Catatan       daftar siswa kosong; blob berukuran ${kb} KB (di bawah target skala).`);
  }

  if (!options.write) {
    console.log("\nDry run: tidak ada penulisan yang dikirim. Tambahkan --write untuk menjalankan.");
    return;
  }
  console.log(
    `\nPERINGATAN: ${options.requests} permintaan tulis dikirim ke ${options.url}.` +
      (syntheticCount ? " Siswa sintetis akan ditulis lalu dipulihkan." : "")
  );

  const samples = await Promise.all(
    Array.from({ length: options.requests }, () => postSync(options.url, cookie, patch))
  );
  const report = summarize(samples);
  console.log(`\np50           ${formatMs(report.p50Ms)}`);
  console.log(`p95           ${formatMs(report.p95Ms)}`);
  console.log(`maks          ${formatMs(report.maxMs)}`);
  const failures = samples.filter((sample) => !sample.ok).length;
  console.log(`gagal         ${(report.failureRate * 100).toFixed(1)} %  (${failures} / ${report.count})`);
  console.log(`status        ${Object.entries(report.statuses).map(([s, n]) => `${s}: ${n}`).join(", ")}`);
  const networkErrors = samples.filter((sample) => sample.error);
  for (const sample of networkErrors.slice(0, 3)) console.log(`jaringan      ${sample.error}`);
  console.log("\nCatat angka p95 ini sebagai acuan keputusan F4-1.");

  if (syntheticCount && options.restore) {
    const restore = await postSync(options.url, cookie, { ...patch, students: snapshot.students });
    console.log(
      restore.ok
        ? `Pemulihan     daftar siswa asli dikembalikan (HTTP ${restore.status}).`
        : `Pemulihan     GAGAL (HTTP ${restore.status}) — hapus siswa "loadtest-stu-*" secara manual.`
    );
  }
}

main().catch((error) => {
  console.error(`\nLoad test tidak dapat dijalankan: ${error.message}`);
  process.exitCode = 1;
});
