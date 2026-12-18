import { getTeacher } from "./db";
import { loadSettings } from "./settings";
import type { AttendanceRecord, Session, Student } from "./types";
import { dateKeyOf, localDateKey, localMonthKey } from "./local-date";

/*
 * Monthly attendance helpers shared by the Teacher dashboard (Reports tab) and
 * the Guardian portal (Reports tab). Day keys are local calendar dates (see
 * local-date.ts), so a 07:00 check-in counts on that day rather than the UTC
 * day before; times are shown in local time.
 */

export interface DayRow {
  /** YYYY-MM-DD */
  date: string;
  status: "present" | "late" | "absent";
  checkIn: string | null;
  checkOut: string | null;
}

export interface ChildSummary {
  student: Student;
  present: number;
  late: number;
  absent: number;
  /** Minutes after midnight of each day's first check-in. */
  inMinutes: number[];
  /** Minutes after midnight of each day's last check-out. */
  outMinutes: number[];
  days: DayRow[];
}

export interface ClassSummary {
  classSection: string;
  children: number;
  present: number;
  late: number;
  absent: number;
  inMinutes: number[];
  outMinutes: number[];
}

export function currentMonth(): string {
  return localMonthKey();
}

/** Weekdays (Mon–Fri) of a YYYY-MM month, from the 1st up to and including today. */
export function weekdaysUpTo(ym: string): string[] {
  const [y, m] = ym.split("-").map(Number) as [number, number];
  const today = localDateKey();
  const lastDay = new Date(y, m, 0).getDate();
  const days: string[] = [];
  for (let d = 1; d <= lastDay; d++) {
    const dt = new Date(y, m - 1, d);
    const key = localDateKey(dt);
    const dow = dt.getDay();
    if (dow === 0 || dow === 6) continue;
    if (key > today) break;
    days.push(key);
  }
  return days;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function minutesOf(iso: string): number {
  const d = new Date(iso);
  return d.getHours() * 60 + d.getMinutes();
}

function cutoffMinutes(cutoff: string): number {
  const [h, m] = cutoff.split(":").map(Number);
  return (h ?? 9) * 60 + (m ?? 0);
}

export function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

/** Average of minute-of-day values as HH:MM, or null when there are none. */
export function formatMinutes(mins: number[]): string | null {
  if (mins.length === 0) return null;
  const avg = Math.round(mins.reduce((a, b) => a + b, 0) / mins.length);
  return `${pad2(Math.floor(avg / 60))}:${pad2(avg % 60)}`;
}

/**
 * Build one child's monthly summary. A check-in is "late" when it was flagged
 * late at check-in, or when it happened after the school's cutoff time.
 */
export function summarizeStudent(
  student: Student,
  attendance: AttendanceRecord[],
  month: string,
  cutoff: string = loadSettings().checkInCutoff,
): ChildSummary {
  const cutoffMin = cutoffMinutes(cutoff);
  const recs = attendance.filter(
    (a) => a.studentId === student.id && dateKeyOf(a.timestamp).slice(0, 7) === month,
  );
  const byDay = new Map<string, AttendanceRecord[]>();
  for (const r of recs) {
    const key = dateKeyOf(r.timestamp);
    byDay.set(key, [...(byDay.get(key) ?? []), r]);
  }

  const summary: ChildSummary = {
    student,
    present: 0,
    late: 0,
    absent: 0,
    inMinutes: [],
    outMinutes: [],
    days: [],
  };

  for (const date of weekdaysUpTo(month)) {
    const dayRecs = [...(byDay.get(date) ?? [])].sort((a, b) =>
      a.timestamp.localeCompare(b.timestamp),
    );
    const firstIn = dayRecs.find((r) => r.type === "checkin");
    const outs = dayRecs.filter((r) => r.type === "checkout");
    const lastOut = outs[outs.length - 1];

    if (!firstIn) {
      summary.absent++;
      summary.days.push({ date, status: "absent", checkIn: null, checkOut: null });
      continue;
    }

    const isLate = firstIn.late ?? minutesOf(firstIn.timestamp) > cutoffMin;
    summary.present++;
    if (isLate) summary.late++;
    summary.inMinutes.push(minutesOf(firstIn.timestamp));
    if (lastOut) summary.outMinutes.push(minutesOf(lastOut.timestamp));

    summary.days.push({
      date,
      status: isLate ? "late" : "present",
      checkIn: formatTime(firstIn.timestamp),
      checkOut: lastOut ? formatTime(lastOut.timestamp) : null,
    });
  }

  return summary;
}

/** Roll child summaries up into one row per class. */
export function summarizeClasses(list: ChildSummary[]): ClassSummary[] {
  const map = new Map<string, ClassSummary>();
  for (const c of list) {
    const key = c.student.classSection;
    const cur = map.get(key) ?? {
      classSection: key,
      children: 0,
      present: 0,
      late: 0,
      absent: 0,
      inMinutes: [],
      outMinutes: [],
    };
    cur.children++;
    cur.present += c.present;
    cur.late += c.late;
    cur.absent += c.absent;
    cur.inMinutes.push(...c.inMinutes);
    cur.outMinutes.push(...c.outMinutes);
    map.set(key, cur);
  }
  return [...map.values()].sort((a, b) => a.classSection.localeCompare(b.classSection));
}

/**
 * Which classes a logged-in teacher may see. Head Admin sees everything
 * (null). A teacher sees only their assigned classes — and a teacher with no
 * assigned classes sees nothing (empty array) until the Head Admin assigns one.
 */
export function visibleClasses(session: Session): string[] | null {
  if (session?.role !== "admin") return [];
  if (session.teacherRole === "head") return null;
  const teacher = getTeacher(session.teacherId);
  if (!teacher) return [];
  return teacher.assignedClasses;
}

export function reportToCSV(list: ChildSummary[]): string {
  const rows: string[][] = [
    [
      "Student ID",
      "Name",
      "Class",
      "Days present",
      "Late",
      "Absent",
      "Avg check-in",
      "Avg check-out",
    ],
  ];
  for (const c of list) {
    rows.push([
      c.student.id,
      c.student.fullName,
      c.student.classSection,
      String(c.present),
      String(c.late),
      String(c.absent),
      formatMinutes(c.inMinutes) ?? "—",
      formatMinutes(c.outMinutes) ?? "—",
    ]);
  }
  return rows.map((row) => row.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(",")).join("\n");
}
