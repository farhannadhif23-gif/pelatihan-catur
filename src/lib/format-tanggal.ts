const MONTHS_ID = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
] as const;

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function formatYmd(year: number, month: number, day: number): string {
  const name = MONTHS_ID[month - 1];
  if (!name || day < 1 || day > 31) return "—";
  return `${day} ${name} ${year}`;
}

/** Format a calendar date or timestamp as Indonesian text in the WIB calendar. */
export function formatTanggalId(value: string | Date | null | undefined): string {
  if (value == null) return "—";
  if (value instanceof Date) {
    if (!Number.isFinite(value.getTime())) return "—";
    return formatTanggalId(value.toISOString());
  }
  const raw = value.trim();
  if (!raw) return "—";

  const dateOnly = ISO_DATE_RE.exec(raw);
  if (dateOnly) {
    return formatYmd(Number(dateOnly[1]), Number(dateOnly[2]), Number(dateOnly[3]));
  }

  const parsed = Date.parse(raw);
  if (!Number.isFinite(parsed)) return raw;

  const wib = new Date(parsed + 7 * 60 * 60 * 1000);
  return formatYmd(wib.getUTCFullYear(), wib.getUTCMonth() + 1, wib.getUTCDate());
}
