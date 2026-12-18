/*
 * Local calendar dates.
 *
 * The school day is a local-time concept: a 07:00 check-in in a UTC+8 school is
 * 23:00 UTC on the previous day. Every "today", month and day bucket in the app
 * therefore uses the device's local calendar, never the UTC date.
 */

/** YYYY-MM-DD in local time. */
export function localDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/** YYYY-MM in local time. */
export function localMonthKey(date: Date = new Date()): string {
  return localDateKey(date).slice(0, 7);
}

/** Local calendar date of an ISO timestamp (falls back to the raw prefix). */
export function dateKeyOf(iso: string): string {
  const parsed = new Date(iso);
  return Number.isNaN(parsed.getTime()) ? iso.slice(0, 10) : localDateKey(parsed);
}
