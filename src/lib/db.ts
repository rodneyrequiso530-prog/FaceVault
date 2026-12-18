import type {
  Admin,
  Announcement,
  AbsenceReply,
  AttendanceRecord,
  DuplicateAlert,
  Guardian,
  GuardianNotification,
  PasswordReset,
  PickupPerson,
  Session,
  Student,
  Teacher,
} from "./types";
import { dateKeyOf, localDateKey } from "./local-date";

/*
 * Nursery-Guard local data layer.
 *
 * Cloud is not enabled on this project, so records live in localStorage for the
 * demo. When Cloud is enabled, this is the single module to swap for a real
 * database. Passwords are hashed with PBKDF2 (Web Crypto) — plaintext passwords
 * are never stored.
 */

const STUDENTS_KEY = "nurseryguard.students.v1";
const ADMIN_KEY = "nurseryguard.admin.v1";
const ATTENDANCE_KEY = "nurseryguard.attendance.v1";
const ALERTS_KEY = "nurseryguard.alerts.v1";
const NOTIFICATIONS_KEY = "nurseryguard.notifications.v1";
const SESSION_KEY = "nurseryguard.session.v1";

/** Minimum gap between two check-ins for the same student (milliseconds). */
const CHECKIN_COOLDOWN_MS = 10 * 60 * 1000;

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
    /* quota — ignore for demo */
  }
}

/* ---------------- students ---------------- */

export function loadStudents(): Student[] {
  const list = read<Student[]>(STUDENTS_KEY, []);
  return Array.isArray(list) ? list : [];
}

export function saveStudents(students: Student[]): void {
  write(STUDENTS_KEY, students);
}

export function getStudent(id: string): Student | undefined {
  return loadStudents().find((s) => s.id === id);
}

export function getStudentByEmail(email: string): Student | undefined {
  const target = email.trim().toLowerCase();
  return loadStudents().find((s) => s.email.toLowerCase() === target);
}

export function addStudent(student: Student): Student[] {
  const next = [...loadStudents(), student];
  saveStudents(next);
  return next;
}

export function updateStudent(updated: Student): Student[] {
  const next = loadStudents().map((s) => (s.id === updated.id ? updated : s));
  saveStudents(next);
  return next;
}

export function deleteStudent(id: string): Student[] {
  const next = loadStudents().filter((s) => s.id !== id);
  saveStudents(next);
  // also drop their attendance history and notifications
  saveAttendance(loadAttendance().filter((a) => a.studentId !== id));
  saveNotifications(loadNotifications().filter((n) => n.studentId !== id));
  return next;
}

export function generateStudentId(): string {
  const year = new Date().getFullYear();
  const existing = new Set(
    loadStudents().map((s) => s.id.trim().toLowerCase().replace(/\s+/g, "")),
  );
  let seq = 1;
  let id = "";
  do {
    id = `NG-${year}-${String(seq).padStart(4, "0")}`;
    seq++;
  } while (existing.has(id.toLowerCase()));
  return id;
}

/**
 * Whether a Student ID is already used by another student (Active or Inactive),
 * ignoring capital letters and spaces. Pass `excludeId` to ignore the student
 * being edited.
 */
export function isStudentIdTaken(id: string, excludeId?: string): boolean {
  const target = id.trim().toLowerCase().replace(/\s+/g, "");
  if (!target) return false;
  return loadStudents().some(
    (s) => s.id !== excludeId && s.id.trim().toLowerCase().replace(/\s+/g, "") === target,
  );
}

/* ---------------- guardians ---------------- */

const GUARDIANS_KEY = "nurseryguard.guardians.v1";

export function loadGuardians(): Guardian[] {
  const list = read<Guardian[]>(GUARDIANS_KEY, []);
  return Array.isArray(list) ? list : [];
}

export function saveGuardians(guardians: Guardian[]): void {
  write(GUARDIANS_KEY, guardians);
}

export function getGuardian(id: string): Guardian | undefined {
  return loadGuardians().find((g) => g.id === id);
}

export function getGuardianByEmail(email: string): Guardian | undefined {
  const target = email.trim().toLowerCase();
  return loadGuardians().find((g) => g.email.trim().toLowerCase() === target);
}

export function addGuardian(g: Guardian): Guardian[] {
  const next = [...loadGuardians(), g];
  saveGuardians(next);
  return next;
}

export function updateGuardian(updated: Guardian): Guardian[] {
  const next = loadGuardians().map((g) => (g.id === updated.id ? updated : g));
  saveGuardians(next);
  return next;
}

/* ---------------- teachers ---------------- */

const TEACHERS_KEY = "nurseryguard.teachers.v1";

export function loadTeachers(): Teacher[] {
  const list = read<Teacher[]>(TEACHERS_KEY, []);
  return Array.isArray(list) ? list : [];
}

export function saveTeachers(teachers: Teacher[]): void {
  write(TEACHERS_KEY, teachers);
}

export function getTeacher(id: string): Teacher | undefined {
  return loadTeachers().find((t) => t.id === id);
}

export function getTeacherByEmail(email: string): Teacher | undefined {
  const target = email.trim().toLowerCase();
  return loadTeachers().find((t) => t.email.trim().toLowerCase() === target);
}

export function addTeacher(teacher: Teacher): Teacher[] {
  const next = [...loadTeachers(), teacher];
  saveTeachers(next);
  return next;
}

export function updateTeacher(updated: Teacher): Teacher[] {
  const next = loadTeachers().map((t) => (t.id === updated.id ? updated : t));
  saveTeachers(next);
  return next;
}

export function deleteTeacher(id: string): Teacher[] {
  const next = loadTeachers().filter((t) => t.id !== id);
  saveTeachers(next);
  return next;
}

/* ---------------- announcements ---------------- */

const ANNOUNCEMENTS_KEY = "nurseryguard.announcements.v1";
const ABSENCE_KEY = "nurseryguard.absence.v1";
const RESETS_KEY = "nurseryguard.resets.v1";

export function loadAnnouncements(): Announcement[] {
  const list = read<Announcement[]>(ANNOUNCEMENTS_KEY, []);
  return Array.isArray(list) ? list : [];
}

export function saveAnnouncements(list: Announcement[]): void {
  write(ANNOUNCEMENTS_KEY, list);
}

export function addAnnouncement(a: Announcement): Announcement[] {
  const next = [a, ...loadAnnouncements()];
  saveAnnouncements(next);
  return next;
}

export function deleteAnnouncement(id: string): Announcement[] {
  const next = loadAnnouncements().filter((a) => a.id !== id);
  saveAnnouncements(next);
  return next;
}

export function loadAbsenceReplies(): AbsenceReply[] {
  const list = read<AbsenceReply[]>(ABSENCE_KEY, []);
  return Array.isArray(list) ? list : [];
}

export function saveAbsenceReplies(list: AbsenceReply[]): void {
  write(ABSENCE_KEY, list);
}

export function addAbsenceReply(reply: AbsenceReply): void {
  const filtered = loadAbsenceReplies().filter(
    (r) => !(r.studentId === reply.studentId && r.date === reply.date),
  );
  saveAbsenceReplies([...filtered, reply]);
}

export function loadResets(): PasswordReset[] {
  const list = read<PasswordReset[]>(RESETS_KEY, []);
  return Array.isArray(list) ? list : [];
}

export function saveResets(list: PasswordReset[]): void {
  write(RESETS_KEY, list);
}

export function createReset(email: string, role: "admin" | "guardian"): PasswordReset {
  const token = crypto.randomUUID().replace(/-/g, "").slice(0, 12);
  const reset: PasswordReset = {
    token,
    email: email.trim().toLowerCase(),
    role,
    expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    used: false,
  };
  saveResets([...loadResets(), reset]);
  return reset;
}

export function consumeReset(token: string): PasswordReset | null {
  const resets = loadResets();
  const reset = resets.find((r) => r.token === token);
  if (!reset || reset.used || new Date(reset.expiresAt).getTime() < Date.now()) {
    return null;
  }
  saveResets(resets.map((r) => (r.token === token ? { ...r, used: true } : r)));
  return reset;
}

export function getGuardiansForStudent(studentId: string): Guardian[] {
  return loadGuardians().filter((g) => g.studentIds.includes(studentId));
}

export function getStudentsForGuardian(guardianId: string): Student[] {
  const g = getGuardian(guardianId);
  if (!g) return [];
  return loadStudents().filter((s) => g.studentIds.includes(s.id));
}

/* ---------------- admin ---------------- */

export function loadAdmin(): Admin | null {
  return read<Admin | null>(ADMIN_KEY, null);
}

export function saveAdmin(admin: Admin): void {
  write(ADMIN_KEY, admin);
}

/* ---------------- attendance ---------------- */

export function loadAttendance(): AttendanceRecord[] {
  const list = read<AttendanceRecord[]>(ATTENDANCE_KEY, []);
  return Array.isArray(list) ? list : [];
}

export function saveAttendance(records: AttendanceRecord[]): void {
  write(ATTENDANCE_KEY, records);
}

/**
 * Record a check-in. Returns the new record, or null if the student already
 * checked in within the cooldown window (10 minutes) — in which case nothing
 * is saved and no notification is sent.
 */
export function addAttendance(
  studentId: string,
  photo: string,
  notificationStatus: "sent" | "failed",
): AttendanceRecord | null {
  const now = Date.now();
  const recent = loadAttendance().find((a) => {
    if (a.studentId !== studentId) return false;
    return now - new Date(a.timestamp).getTime() < CHECKIN_COOLDOWN_MS;
  });
  if (recent) return null;

  const record: AttendanceRecord = {
    id: crypto.randomUUID(),
    studentId,
    type: "checkin",
    timestamp: new Date().toISOString(),
    photo,
    notificationStatus,
  };
  saveAttendance([...loadAttendance(), record]);
  return record;
}

export function getAttendanceForStudent(studentId: string): AttendanceRecord[] {
  return loadAttendance()
    .filter((a) => a.studentId === studentId)
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp));
}

export function isCheckedInToday(studentId: string): boolean {
  const today = localDateKey();
  return loadAttendance().some(
    (a) => a.studentId === studentId && a.type === "checkin" && dateKeyOf(a.timestamp) === today,
  );
}

export function isCheckedOutToday(studentId: string): boolean {
  const today = localDateKey();
  return loadAttendance().some(
    (a) => a.studentId === studentId && a.type === "checkout" && dateKeyOf(a.timestamp) === today,
  );
}

/**
 * Record a check-out. Returns the new record, or null if the student hasn't
 * checked in today or already checked out within the cooldown window.
 */
export function addCheckOut(
  studentId: string,
  photo: string,
  pickedUpBy: string | null,
  notOnList: boolean,
  notificationStatus: "sent" | "failed",
): AttendanceRecord | null {
  const now = Date.now();
  const existing = loadAttendance();
  const today = localDateKey();
  const todays = existing.filter(
    (a) => a.studentId === studentId && dateKeyOf(a.timestamp) === today,
  );
  if (!todays.some((a) => a.type === "checkin")) return null;
  const recentCheckout = todays.find(
    (a) => a.type === "checkout" && now - new Date(a.timestamp).getTime() < CHECKIN_COOLDOWN_MS,
  );
  if (recentCheckout) return null;

  const record: AttendanceRecord = {
    id: crypto.randomUUID(),
    studentId,
    type: "checkout",
    timestamp: new Date().toISOString(),
    photo,
    notificationStatus,
    late: false,
    pickedUpBy,
    notOnList,
  };
  saveAttendance([...existing, record]);
  return record;
}

export function getTodaysCheckIns(): AttendanceRecord[] {
  const today = localDateKey();
  return loadAttendance()
    .filter((a) => a.type === "checkin" && dateKeyOf(a.timestamp) === today)
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp));
}

export function getTodaysCheckOuts(): AttendanceRecord[] {
  const today = localDateKey();
  return loadAttendance()
    .filter((a) => a.type === "checkout" && dateKeyOf(a.timestamp) === today)
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp));
}

export function getNotCheckedInStudents(students: Student[]): Student[] {
  return students.filter((s) => !isCheckedInToday(s.id));
}

/** Delete check-in/out snapshot photos older than retentionDays. Keep the record. */
export function cleanupOldPhotos(retentionDays: number): void {
  const cutoff = Date.now() - retentionDays * 24 * 60 * 60 * 1000;
  const next = loadAttendance().map((a) =>
    new Date(a.timestamp).getTime() < cutoff ? { ...a, photo: "" } : a,
  );
  saveAttendance(next);
}

/* ---------------- duplicate alerts ---------------- */

export function loadAlerts(): DuplicateAlert[] {
  const list = read<DuplicateAlert[]>(ALERTS_KEY, []);
  return Array.isArray(list) ? list : [];
}

export function saveAlerts(alerts: DuplicateAlert[]): void {
  write(ALERTS_KEY, alerts);
}

export function addAlert(
  kind: DuplicateAlert["kind"],
  enteredName: string,
  matchedStudentId: string | null,
  adminApproved = false,
): DuplicateAlert {
  const alert: DuplicateAlert = {
    id: crypto.randomUUID(),
    kind,
    enteredName,
    matchedStudentId,
    adminApproved,
    timestamp: new Date().toISOString(),
  };
  saveAlerts([alert, ...loadAlerts()]);
  return alert;
}

export function clearAlerts(): void {
  saveAlerts([]);
}

/* ---------------- guardian notifications ---------------- */

export function loadNotifications(): GuardianNotification[] {
  const list = read<GuardianNotification[]>(NOTIFICATIONS_KEY, []);
  return Array.isArray(list) ? list : [];
}

export function saveNotifications(notifs: GuardianNotification[]): void {
  write(NOTIFICATIONS_KEY, notifs);
}

export function addNotification(
  studentId: string,
  attendanceId: string | null,
  message: string,
  type: GuardianNotification["type"] = "checkin",
): GuardianNotification {
  const notif: GuardianNotification = {
    id: crypto.randomUUID(),
    studentId,
    attendanceId,
    message,
    type,
    timestamp: new Date().toISOString(),
    read: false,
  };
  saveNotifications([notif, ...loadNotifications()]);
  return notif;
}

/** Send a notification to every guardian linked to a student. */
export function notifyAllGuardians(
  studentId: string,
  message: string,
  type: GuardianNotification["type"],
  attendanceId: string | null = null,
): void {
  addNotification(studentId, attendanceId, message, type);
}

export function getNotificationsForStudent(studentId: string): GuardianNotification[] {
  return loadNotifications()
    .filter((n) => n.studentId === studentId)
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp));
}

export function getUnreadCount(studentId: string): number {
  return loadNotifications().filter((n) => n.studentId === studentId && !n.read).length;
}

export function markAllNotificationsRead(studentId: string): void {
  const next = loadNotifications().map((n) =>
    n.studentId === studentId ? { ...n, read: true } : n,
  );
  saveNotifications(next);
}

/* ---------------- session ---------------- */

export function loadSession(): Session {
  return read<Session>(SESSION_KEY, null);
}

export function saveSession(session: Session): void {
  write(SESSION_KEY, session);
}

export function clearSession(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(SESSION_KEY);
}

/* ---------------- passwords (PBKDF2 via Web Crypto) ---------------- */

function toBase64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]!);
  return btoa(bin);
}

function fromBase64(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, [
    "deriveBits",
  ]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt: salt.buffer as ArrayBuffer, iterations: 100_000, hash: "SHA-256" },
    keyMaterial,
    256,
  );
  return `pbkdf2$100000$${toBase64(salt)}$${toBase64(new Uint8Array(bits))}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  try {
    const parts = stored.split("$");
    if (parts.length !== 4 || parts[0] !== "pbkdf2") return false;
    const iterations = Number(parts[1]);
    const salt = fromBase64(parts[2]!);
    const enc = new TextEncoder();
    const keyMaterial = await crypto.subtle.importKey(
      "raw",
      enc.encode(password),
      "PBKDF2",
      false,
      ["deriveBits"],
    );
    const bits = await crypto.subtle.deriveBits(
      { name: "PBKDF2", salt: salt.buffer as ArrayBuffer, iterations, hash: "SHA-256" },
      keyMaterial,
      256,
    );
    return toBase64(new Uint8Array(bits)) === parts[3];
  } catch {
    return false;
  }
}

/* ---------------- face matching ---------------- */

function descriptorDistance(a: number[], b: number[]): number {
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0);
    sum += d * d;
  }
  return Math.sqrt(sum);
}

/**
 * Compare a captured descriptor against every stored descriptor of every
 * active student. The best (lowest) distance across a student's 3 reference
 * descriptors wins.
 */
export function findStudentMatch(
  descriptor: number[],
  students: Student[],
  threshold = 0.55,
): { student: Student | null; distance: number; confidence: number } {
  let bestStudent: Student | null = null;
  let bestDistance = Infinity;
  for (const s of students) {
    if (s.status !== "active") continue;
    for (const ref of s.descriptors) {
      const d = descriptorDistance(descriptor, ref);
      if (d < bestDistance) {
        bestDistance = d;
        bestStudent = s;
      }
    }
  }
  const confidence = Number.isFinite(bestDistance) ? Math.max(0, 1 - bestDistance / threshold) : 0;
  return {
    student: bestDistance <= threshold ? bestStudent : null,
    distance: bestDistance,
    confidence,
  };
}

/**
 * Check whether a student with the same full name and birthdate already
 * exists. Returns the matching student (any status) or null.
 */
export function findDetailsDuplicate(fullName: string, birthdate: string): Student | null {
  const targetName = fullName.trim().toLowerCase();
  const list = loadStudents();
  const match = list.find(
    (s) => s.fullName.trim().toLowerCase() === targetName && s.birthdate === birthdate,
  );
  return match ?? null;
}

/**
 * Compare a captured descriptor against every descriptor of every existing
 * student (Active AND Inactive), ignoring any exclusion set. Used to block
 * the same face from being saved to two accounts.
 */
export function findFaceDuplicate(
  descriptor: number[],
  excludeIds: string[] = [],
): { student: Student | null; distance: number } {
  const exclude = new Set(excludeIds);
  let bestStudent: Student | null = null;
  let bestDistance = Infinity;
  for (const s of loadStudents()) {
    if (exclude.has(s.id)) continue;
    for (const ref of s.descriptors) {
      const d = descriptorDistance(descriptor, ref);
      if (d < bestDistance) {
        bestDistance = d;
        bestStudent = s;
      }
    }
  }
  return {
    student: bestDistance <= 0.55 ? bestStudent : null,
    distance: bestDistance,
  };
}

/* ---------------- CSV export ---------------- */

export function attendanceToCSV(records: AttendanceRecord[], students: Student[]): string {
  const byId = new Map(students.map((s) => [s.id, s]));
  const rows = [["Date", "Time", "Student ID", "Name", "Class", "Guardian", "Notification"]];
  for (const r of [...records].sort((a, b) => a.timestamp.localeCompare(b.timestamp))) {
    const s = byId.get(r.studentId);
    const d = new Date(r.timestamp);
    rows.push([
      d.toLocaleDateString(),
      d.toLocaleTimeString(),
      r.studentId,
      s?.fullName ?? "—",
      s?.classSection ?? "—",
      s?.parentName ?? "—",
      r.notificationStatus === "sent" ? "Sent" : "Failed",
    ]);
  }
  return rows
    .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(","))
    .join("\n");
}

export function downloadCSV(filename: string, csv: string): void {
  if (typeof window === "undefined") return;
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
