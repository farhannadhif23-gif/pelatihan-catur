import type { StudentRecord } from "@/types/ssci";

export type SchoolRosterResult =
  | { ok: true; students: StudentRecord[] }
  | { ok: false; error: "Roster belum tersedia." };

/**
 * Prefer the workspace roster. Production never falls back to the local file:
 * an empty workspace is reported instead of validating against a missing list.
 */
export function resolveSchoolStudents(
  payload: Record<string, unknown> | null | undefined,
  options: { production: boolean; fallback: StudentRecord[] }
): SchoolRosterResult {
  const list = payload && Array.isArray(payload.students) ? (payload.students as StudentRecord[]) : [];
  if (list.length > 0) return { ok: true, students: list };
  if (options.production) return { ok: false, error: "Roster belum tersedia." };
  return { ok: true, students: options.fallback };
}
