/**
 * SSCI Learn v4 — Shared Security, Date (WIB), and Sanitization Utilities
 * Safe to import from both Server Components / API routes and Client Components.
 */

const FORMULA_PREFIX_RE = /^[=+\-@\t\r]/;

/**
 * Neutralize CSV formula injection (Excel/Sheets DDE) and properly escape double quotes.
 * Only strings are escaped: a negative number must stay numeric so Excel can sum it.
 */
export function sanitizeCsvCell(value: string | number | boolean | null | undefined): string {
  const raw = String(value ?? "");
  const safe = typeof value === "string" && FORMULA_PREFIX_RE.test(raw) ? `'${raw}` : raw;
  const escaped = safe.replace(/"/g, '""');
  return `"${escaped}"`;
}

/** Random request id that also works on insecure origins (plain-HTTP LAN) lacking crypto.randomUUID. */
export function randomId(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const bytes = new Uint8Array(16);
  if (typeof crypto.getRandomValues === "function") {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Validate and normalize external lesson video URLs to privacy-enhanced embed allowlist.
 * Only YouTube and Vimeo HTTPS URLs are permitted. Returns null for unsafe/invalid URLs.
 */
export function normalizeSafeVideoUrl(rawUrl: string | null | undefined): string | null {
  const trimmed = (rawUrl ?? "").trim();
  if (!trimmed) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== "https:") return null;
  const host = parsed.hostname.toLowerCase();

  // YouTube watch / shorts / embed / youtu.be
  const YT_ID_RE = /^[A-Za-z0-9_-]{11}$/;
  if (host === "youtu.be") {
    const id = parsed.pathname.slice(1).split("/")[0];
    return YT_ID_RE.test(id) ? `https://www.youtube-nocookie.com/embed/${id}?rel=0` : null;
  }
  if (
    host === "www.youtube.com" ||
    host === "youtube.com" ||
    host === "m.youtube.com" ||
    host === "www.youtube-nocookie.com" ||
    host === "youtube-nocookie.com"
  ) {
    if (parsed.pathname === "/watch") {
      const id = parsed.searchParams.get("v") ?? "";
      return YT_ID_RE.test(id) ? `https://www.youtube-nocookie.com/embed/${id}?rel=0` : null;
    }
    const parts = parsed.pathname.split("/").filter(Boolean);
    if ((parts[0] === "embed" || parts[0] === "shorts") && YT_ID_RE.test(parts[1] ?? "")) {
      return `https://www.youtube-nocookie.com/embed/${parts[1]}?rel=0`;
    }
    return null;
  }

  // Vimeo
  const VIMEO_ID_RE = /^\d{5,15}$/;
  if (host === "vimeo.com" || host === "www.vimeo.com") {
    const id = parsed.pathname.split("/").filter(Boolean)[0] ?? "";
    return VIMEO_ID_RE.test(id) ? `https://player.vimeo.com/video/${id}` : null;
  }
  if (host === "player.vimeo.com") {
    const parts = parsed.pathname.split("/").filter(Boolean);
    if (parts[0] === "video" && VIMEO_ID_RE.test(parts[1] ?? "")) {
      return `https://player.vimeo.com/video/${parts[1]}`;
    }
  }

  return null;
}

/** Strict Lichess puzzle ID validation to prevent path injection / SSRF */
export function isValidLichessPuzzleId(id: string): boolean {
  return /^[A-Za-z0-9]{4,12}$/.test(id.trim());
}

/** Return current calendar date (YYYY-MM-DD) in Asia/Jakarta (WIB, UTC+7) */
export function todayWibIso(now: Date = new Date()): string {
  // WIB has no DST; fixed UTC+7 offset guarantees identical results across Node/browsers
  const wibMs = now.getTime() + 7 * 60 * 60 * 1000;
  return new Date(wibMs).toISOString().slice(0, 10);
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isIsoDate(value: string | undefined | null): value is string {
  return Boolean(value && ISO_DATE_RE.test(value.trim()));
}

/** True when value is a real YYYY-MM-DD calendar day that is today or earlier in WIB. */
export function isCalendarDateOnOrBeforeTodayWib(
  value: string | null | undefined,
  now: Date = new Date()
): boolean {
  if (!value || !ISO_DATE_RE.test(value)) return false;
  const dt = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(dt.getTime()) || dt.toISOString().slice(0, 10) !== value) return false;
  return value <= todayWibIso(now);
}

/** Add whole calendar days to an ISO date (YYYY-MM-DD); UTC arithmetic avoids DST drift. */
export function addDaysToIsoDate(isoDate: string, days: number): string {
  const baseMs = Date.parse(`${isoDate}T00:00:00Z`);
  if (!Number.isFinite(baseMs)) return isoDate;
  return new Date(baseMs + days * 86_400_000).toISOString().slice(0, 10);
}

/** Exact integer calendar-day difference (toIso - fromIso) */
export function diffDaysIso(fromIso: string, toIso: string): number {
  const fromMs = Date.parse(`${fromIso}T00:00:00Z`);
  const toMs = Date.parse(`${toIso}T00:00:00Z`);
  if (!Number.isFinite(fromMs) || !Number.isFinite(toMs)) return 0;
  return Math.round((toMs - fromMs) / 86_400_000);
}

/**
 * Deterministic Daily Streak updater using ISO dates (WIB) + automatic Streak Freeze.
 * - Same day (diff <= 0): keep current streak (minimum 1 once active).
 * - Next day (diff === 1): streak + 1.
 * - Missed 1 day (diff === 2) with streakFreezeLeft > 0: keep streak + 1 and consume 1 freeze!
 * - Missed > 1 day (or no freeze): reset streak to 1.
 */
export function computeUpdatedStreak(params: {
  currentStreak: number;
  streakFreezeLeft: number;
  lastActiveDate?: string | null;
  todayIso?: string;
}): {
  streak: number;
  streakFreezeLeft: number;
  lastActiveDate: string;
  freezeUsed: boolean;
} {
  const today = params.todayIso ?? todayWibIso();
  const baseStreak = Math.max(0, params.currentStreak);
  const baseFreeze = Math.max(0, params.streakFreezeLeft);

  if (!isIsoDate(params.lastActiveDate)) {
    return {
      streak: Math.max(1, baseStreak),
      streakFreezeLeft: baseFreeze,
      lastActiveDate: today,
      freezeUsed: false,
    };
  }

  const gap = diffDaysIso(params.lastActiveDate, today);
  if (gap <= 0) {
    return {
      streak: Math.max(1, baseStreak),
      streakFreezeLeft: baseFreeze,
      lastActiveDate: today,
      freezeUsed: false,
    };
  }
  if (gap === 1) {
    return {
      streak: baseStreak + 1,
      streakFreezeLeft: baseFreeze,
      lastActiveDate: today,
      freezeUsed: false,
    };
  }
  if (gap === 2 && baseFreeze > 0) {
    return {
      streak: baseStreak + 1,
      streakFreezeLeft: baseFreeze - 1,
      lastActiveDate: today,
      freezeUsed: true,
    };
  }
  return {
    streak: 1,
    streakFreezeLeft: baseFreeze,
    lastActiveDate: today,
    freezeUsed: false,
  };
}

/** Render a friendly Indonesian relative label from an ISO date (or legacy text) */
export function formatRelativeLastActive(
  lastActiveDate?: string | null,
  legacyLabel?: string,
  todayIso: string = todayWibIso()
): string {
  if (!isIsoDate(lastActiveDate)) {
    return legacyLabel || "Baru bergabung";
  }
  const gap = diffDaysIso(lastActiveDate, todayIso);
  if (gap <= 0) return "Hari ini";
  if (gap === 1) return "Kemarin";
  if (gap <= 13) return `${gap} hari lalu`;
  return lastActiveDate;
}

/** Deterministic daily puzzle index based on current WIB date */
export function getDailyPuzzleIndex(totalPuzzles: number, todayIso: string = todayWibIso()): number {
  if (totalPuzzles <= 0) return 0;
  let hash = 0;
  for (let i = 0; i < todayIso.length; i++) {
    hash = (hash * 31 + todayIso.charCodeAt(i)) >>> 0;
  }
  return hash % totalPuzzles;
}
