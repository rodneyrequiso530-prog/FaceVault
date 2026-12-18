import {
  addAttendance,
  addCheckOut,
  addStudent,
  findStudentMatch,
  isCheckedInToday,
  isCheckedOutToday,
  loadAttendance,
  loadStudents,
  saveAttendance,
} from "./db";
import {
  backendConfigured,
  matchFaceRemote,
  recordAttendanceRemote,
  remoteToStudent,
} from "./backend";
import type { AttendanceRecord, Student } from "./types";

/*
 * One place that answers "who is this face?" and "save this check-in".
 *
 * With a PHP backend configured, the descriptor is sent to the server and the
 * matching happens there — the browser never holds the full set of descriptors.
 * Without one, the app keeps working on local demo data.
 */

export interface FaceResolution {
  student: Student | null;
  confidence: number;
  distance: number;
  /** The backend could not be reached, timed out, or refused the device. */
  unavailable: boolean;
  checkedInToday: boolean;
  checkedOutToday: boolean;
  lastCheckInAt: string | null;
}

export interface AttendanceOutcome {
  record: AttendanceRecord | null;
  duplicate: boolean;
  unavailable: boolean;
  /** Timestamp of the earlier record when the 10-minute rule blocked a save. */
  lastAt: string | null;
  /** Server-side row id, when the record was saved by the PHP backend. */
  remoteId: number | null;
}

const UNAVAILABLE: FaceResolution = {
  student: null,
  confidence: 0,
  distance: 1,
  unavailable: true,
  checkedInToday: false,
  checkedOutToday: false,
  lastCheckInAt: null,
};

function lastCheckInFor(studentId: string): string | null {
  const record = loadAttendance()
    .filter((a) => a.studentId === studentId && a.type === "checkin")
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp))[0];
  return record ? record.timestamp : null;
}

/** Keep a local copy of a server student so the teacher dashboard can list it. */
function mirrorStudent(student: Student): void {
  if (loadStudents().some((s) => s.id === student.id)) return;
  addStudent(student);
}

/** Keep a local copy of a server check-in/out for the dashboard and attendance log. */
function mirrorRecord(
  studentId: string,
  type: "checkin" | "checkout",
  timestamp: string,
  photo: string,
  pickedUpBy: string | null,
  notOnList: boolean,
  notificationStatus: "sent" | "failed",
): AttendanceRecord {
  const record: AttendanceRecord = {
    id: crypto.randomUUID(),
    studentId,
    type,
    timestamp,
    photo,
    notificationStatus,
    late: false,
    pickedUpBy,
    notOnList,
  };
  saveAttendance([...loadAttendance(), record]);
  return record;
}

/** Identify a face. Never throws — an unreachable backend is reported as `unavailable`. */
export async function resolveFace(descriptor: number[]): Promise<FaceResolution> {
  if (!backendConfigured()) {
    const match = findStudentMatch(descriptor, loadStudents());
    return {
      student: match.student,
      confidence: match.confidence,
      distance: match.distance,
      unavailable: false,
      checkedInToday: match.student ? isCheckedInToday(match.student.id) : false,
      checkedOutToday: match.student ? isCheckedOutToday(match.student.id) : false,
      lastCheckInAt: match.student ? lastCheckInFor(match.student.id) : null,
    };
  }

  try {
    const result = await matchFaceRemote(descriptor);
    const student = result.student ? remoteToStudent(result.student) : null;
    if (student) mirrorStudent(student);
    return {
      student,
      confidence: result.confidence,
      distance: result.distance,
      unavailable: false,
      checkedInToday: result.checkedInToday,
      checkedOutToday: result.checkedOutToday,
      lastCheckInAt: result.lastCheckInAt,
    };
  } catch {
    return { ...UNAVAILABLE };
  }
}

export async function recordCheckIn(
  studentId: string,
  photo: string,
  device: string,
  notificationStatus: "sent" | "failed",
): Promise<AttendanceOutcome> {
  if (!backendConfigured()) {
    const record = addAttendance(studentId, photo, notificationStatus);
    return {
      record,
      duplicate: record === null,
      unavailable: false,
      lastAt: record ? record.timestamp : lastCheckInFor(studentId),
      remoteId: null,
    };
  }

  try {
    const result = await recordAttendanceRemote({
      studentId,
      type: "checkin",
      device,
      photo,
    });
    if (result.duplicate || result.record === null) {
      return {
        record: null,
        duplicate: true,
        unavailable: false,
        lastAt: result.lastCheckInAt,
        remoteId: null,
      };
    }
    const record = mirrorRecord(
      studentId,
      "checkin",
      result.record.timestamp,
      photo,
      null,
      false,
      notificationStatus,
    );
    return {
      record,
      duplicate: false,
      unavailable: false,
      lastAt: result.record.timestamp,
      remoteId: result.record.id,
    };
  } catch {
    return { record: null, duplicate: false, unavailable: true, lastAt: null, remoteId: null };
  }
}

export async function recordCheckOut(
  studentId: string,
  photo: string,
  pickedUpBy: string | null,
  notOnList: boolean,
  device: string,
  notificationStatus: "sent" | "failed",
): Promise<AttendanceOutcome> {
  if (!backendConfigured()) {
    const record = addCheckOut(studentId, photo, pickedUpBy, notOnList, notificationStatus);
    return {
      record,
      duplicate: record === null,
      unavailable: false,
      lastAt: record ? record.timestamp : null,
      remoteId: null,
    };
  }

  try {
    const result = await recordAttendanceRemote({
      studentId,
      type: "checkout",
      device,
      photo,
      pickedUpBy,
      notOnList,
    });
    if (result.duplicate || result.record === null) {
      return {
        record: null,
        duplicate: true,
        unavailable: false,
        lastAt: result.lastCheckOutAt ?? result.lastCheckInAt,
        remoteId: null,
      };
    }
    const record = mirrorRecord(
      studentId,
      "checkout",
      result.record.timestamp,
      photo,
      pickedUpBy,
      notOnList,
      notificationStatus,
    );
    return {
      record,
      duplicate: false,
      unavailable: false,
      lastAt: result.record.timestamp,
      remoteId: result.record.id,
    };
  } catch {
    return { record: null, duplicate: false, unavailable: true, lastAt: null, remoteId: null };
  }
}
