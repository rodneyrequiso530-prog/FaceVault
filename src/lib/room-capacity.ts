import { loadStudents, loadAttendance, loadTeachers, saveAttendance } from "./db";
import { getClassByName, loadClasses } from "./classes";
import { sendStaffEmail } from "./notify";
import type { AttendanceRecord, CapacityAlert, CapacityAlertKind, Student } from "./types";
import { dateKeyOf, localDateKey } from "./local-date";

/*
 * Room capacity tracking.
 *
 * Each class maps to one room, keyed by its class name. A child is "in a room"
 * when they checked in today (to that room) and have not checked out since.
 * A child checked in at a kiosk set to another room counts toward THAT room.
 * Alerts are logged when a check-in pushes a room over / to capacity and clear
 * once check-outs bring the count back to the limit.
 */

const CAP_ALERTS_KEY = "nurseryguard.capacity-alerts.v1";

function read<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* quota */
  }
}

export function loadCapacityAlerts(): CapacityAlert[] {
  const list = read<CapacityAlert[]>(CAP_ALERTS_KEY, []);
  return Array.isArray(list) ? list : [];
}

export function saveCapacityAlerts(list: CapacityAlert[]): void {
  write(CAP_ALERTS_KEY, list);
}

export interface CapacityOutcome {
  over: boolean;
  full: boolean;
  wrongRoom: boolean;
  /** Display name of the room the child was checked in to. */
  roomName: string;
  /** The child's own class. */
  className: string;
  capacity: number;
  count: number;
}

function todayKey(): string {
  return localDateKey();
}

/** studentId -> room (class name) for every child currently in a room. */
export function childrenInRooms(
  students: Student[],
  attendance: AttendanceRecord[],
): Map<string, string> {
  const today = todayKey();
  const byId = new Map(students.map((s) => [s.id, s]));
  const grouped = new Map<string, AttendanceRecord[]>();
  for (const a of attendance) {
    if (dateKeyOf(a.timestamp) !== today) continue;
    grouped.set(a.studentId, [...(grouped.get(a.studentId) ?? []), a]);
  }
  const out = new Map<string, string>();
  for (const [sid, recs] of grouped) {
    const student = byId.get(sid);
    if (!student) continue;
    const sorted = [...recs].sort((a, b) => a.timestamp.localeCompare(b.timestamp));
    const lastIn = [...sorted].reverse().find((r) => r.type === "checkin");
    if (!lastIn) continue;
    const lastOut = [...sorted].reverse().find((r) => r.type === "checkout");
    if (lastOut && lastOut.timestamp > lastIn.timestamp) continue;
    out.set(sid, lastIn.room ?? student.classSection);
  }
  return out;
}

/** Children in a room right now (checked in today, not yet checked out). */
export function studentsInRoomNow(
  roomName: string,
  students: Student[],
  attendance: AttendanceRecord[],
): number {
  let n = 0;
  for (const room of childrenInRooms(students, attendance).values()) {
    if (room === roomName) n++;
  }
  return n;
}

/** Record which room a check-in happened in (kiosk room, or the child's class). */
export function tagAttendanceRoom(recordId: string, room: string): void {
  saveAttendance(loadAttendance().map((a) => (a.id === recordId ? { ...a, room } : a)));
}

function staffEmailsFor(roomName: string): string[] {
  return loadTeachers()
    .filter((t) => t.role === "head" || t.assignedClasses.includes(roomName))
    .map((t) => t.email);
}

function addCapacityAlert(input: {
  kind: CapacityAlertKind;
  roomName: string;
  classId: string | null;
  count: number | null;
  student: Student;
  resolved?: boolean;
}): CapacityAlert {
  const alert: CapacityAlert = {
    id: crypto.randomUUID(),
    kind: input.kind,
    roomName: input.roomName,
    classId: input.classId,
    count: input.count,
    studentId: input.student.id,
    studentName: input.student.fullName,
    timestamp: new Date().toISOString(),
    resolved: input.resolved ?? false,
  };
  saveCapacityAlerts([alert, ...loadCapacityAlerts()]);
  return alert;
}

/** Log an override when a Head Admin registers into a full class anyway. */
export function logCapacityOverride(student: Student): void {
  const cls = getClassByName(student.classSection);
  addCapacityAlert({
    kind: "override",
    roomName: cls?.roomName ?? student.classSection,
    classId: cls?.id ?? null,
    count: cls ? cls.maxCapacity : null,
    student,
    resolved: true,
  });
}

/**
 * Evaluate room capacity and wrong-room after a check-in has been recorded and
 * tagged to its room. `kioskClassName` is the class of the kiosk the child used
 * (null when not in kiosk mode). The check-in is never blocked; alerts are
 * logged and emailed to the room's teachers and the Head Admin.
 */
export function recordCheckInCapacity(
  student: Student,
  kioskClassName: string | null,
): CapacityOutcome {
  const room = kioskClassName ?? student.classSection;
  const roomCls = getClassByName(room);
  const roomDisplay = roomCls?.roomName ?? room;
  const capacity = roomCls?.maxCapacity ?? 0;
  const count = studentsInRoomNow(room, loadStudents(), loadAttendance());

  let over = false;
  let full = false;
  let wrongRoom = false;

  if (capacity > 0 && count > capacity) {
    over = true;
    addCapacityAlert({
      kind: "over",
      roomName: roomDisplay,
      classId: roomCls?.id ?? null,
      count,
      student,
    });
    void sendStaffEmail(
      staffEmailsFor(room),
      `${roomDisplay} is over capacity: ${count}/${capacity}. ${student.fullName} checked in.`,
    );
  } else if (capacity > 0 && count === capacity) {
    full = true;
    addCapacityAlert({
      kind: "full",
      roomName: roomDisplay,
      classId: roomCls?.id ?? null,
      count,
      student,
    });
    void sendStaffEmail(staffEmailsFor(room), `${roomDisplay} is full: ${count}/${capacity}.`);
  }

  if (
    kioskClassName &&
    kioskClassName.trim().toLowerCase() !== student.classSection.trim().toLowerCase()
  ) {
    wrongRoom = true;
    addCapacityAlert({
      kind: "wrongRoom",
      roomName: roomDisplay,
      classId: roomCls?.id ?? null,
      count,
      student,
    });
    void sendStaffEmail(
      staffEmailsFor(kioskClassName),
      `${student.fullName} belongs to ${student.classSection}, not ${roomDisplay}.`,
    );
  }

  return {
    over,
    full,
    wrongRoom,
    roomName: roomDisplay,
    className: student.classSection,
    capacity,
    count,
  };
}

/** Clear alerts once their room is back within capacity (or the child has left). */
export function recomputeCapacityAlerts(): void {
  const alerts = loadCapacityAlerts();
  if (!alerts.some((a) => !a.resolved)) return;
  const rooms = childrenInRooms(loadStudents(), loadAttendance());
  const classById = new Map(loadClasses().map((c) => [c.id, c]));

  let changed = false;
  const next = alerts.map((a) => {
    if (a.resolved) return a;
    if (a.kind === "wrongRoom") {
      if (!rooms.has(a.studentId)) {
        changed = true;
        return { ...a, resolved: true };
      }
      return a;
    }
    const cls = a.classId ? classById.get(a.classId) : undefined;
    if (!cls) return a;
    let live = 0;
    for (const room of rooms.values()) if (room === cls.name) live++;
    const clear = a.kind === "over" ? live <= cls.maxCapacity : live < cls.maxCapacity;
    if (clear) {
      changed = true;
      return { ...a, resolved: true };
    }
    return a;
  });
  if (changed) saveCapacityAlerts(next);
}

/** A short double-beep so over-capacity is noticed on a busy door. */
export function playAlertSound(): void {
  if (typeof window === "undefined") return;
  try {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const beep = (t0: number, freq: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = freq;
      osc.type = "square";
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(0.18, t0 + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.18);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.2);
    };
    const now = ctx.currentTime;
    beep(now, 880);
    beep(now + 0.24, 660);
    setTimeout(() => void ctx.close(), 800);
  } catch {
    /* audio unavailable */
  }
}
