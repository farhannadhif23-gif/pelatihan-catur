import { addDaysToIsoDate } from "@/lib/security";

/** Inclusive look-back used when an admin attendance GET does not name a range. */
export const ATTENDANCE_DEFAULT_LOOKBACK_DAYS = 90;

export function defaultAttendanceDateRange(todayIso: string): {
  fromDate: string;
  toDate: string;
} {
  return {
    fromDate: addDaysToIsoDate(todayIso, -(ATTENDANCE_DEFAULT_LOOKBACK_DAYS - 1)),
    toDate: todayIso,
  };
}
