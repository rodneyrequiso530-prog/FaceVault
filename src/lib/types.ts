export interface PickupPerson {
  id: string;
  name: string;
  /** JPEG data URL. */
  photo: string;
  relationship: string;
  phone: string;
}

export interface Student {
  /** Auto-generated student ID, e.g. NG-2026-0001 */
  id: string;
  fullName: string;
  /** ISO date string (YYYY-MM-DD). */
  birthdate: string;
  classSection: string;
  // Legacy guardian fields — kept for backward compat; the Guardian entity is
  // now the source of truth for logins, but these still hold the primary
  // guardian's contact info for existing records.
  parentName: string;
  phone: string;
  email: string;
  address: string;
  emergencyContact: string;
  passwordHash: string;
  /** Up to 3 face descriptors (128-d each) captured at registration. */
  descriptors: number[][];
  /** One profile photo stored as a JPEG data URL. */
  profilePhoto: string;
  status: "active" | "inactive";
  createdAt: string;
  // --- new fields ---
  guardianIds: string[];
  allergies: string;
  medicalNotes: string;
  doctorContact: string;
  pickupPeople: PickupPerson[];
}

export interface Guardian {
  id: string;
  name: string;
  email: string;
  phone: string;
  /** PBKDF2 hash — guardian logs in with email + this password. */
  passwordHash: string;
  /** IDs of students (children/siblings) this guardian is linked to. */
  studentIds: string[];
  createdAt: string;
}

export interface Admin {
  email: string;
  passwordHash: string;
  schoolName: string;
  setupComplete: boolean;
  createdAt: string;
  /** Check-in cutoff, "HH:MM" — check-ins after this are "Late". */
  checkInCutoff: string;
  /** Days to keep check-in/out snapshot photos before auto-deleting. */
  photoRetentionDays: number;
  /** 4-digit PIN to exit kiosk mode. */
  kioskPin: string;
  /** Invite code a new teacher must enter to self-register. Set by the Head Admin. */
  inviteCode: string;
}

export interface Teacher {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  role: "head" | "teacher";
  /** Class sections this teacher manages. Head admin sees all classes. */
  assignedClasses: string[];
  createdAt: string;
}

export interface AttendanceRecord {
  id: string;
  studentId: string;
  type: "checkin" | "checkout";
  /** ISO timestamp of the check-in/out. */
  timestamp: string;
  /** Snapshot taken from the camera at the moment (JPEG data URL). */
  photo: string;
  /** Whether the guardian notification email was delivered. */
  notificationStatus: "sent" | "failed";
  /** Check-in was after the cutoff time. */
  late?: boolean;
  /** Who picked up the child (for check-outs). */
  pickedUpBy?: string | null;
  /** Check-out was blocked because the adult wasn't on the pickup list. */
  notOnList?: boolean;
  /** Room (class name) the child was checked in to. Falls back to the child's class. */
  room?: string | null;
}

export interface Announcement {
  id: string;
  title: string;
  body: string;
  /** "school" for whole-school, or a class section name. */
  scope: string;
  teacherId: string;
  teacherName: string;
  timestamp: string;
  /** Guardian IDs that have read this announcement. */
  readBy: string[];
}

export interface AbsenceReply {
  id: string;
  studentId: string;
  /** YYYY-MM-DD */
  date: string;
  type: "absent" | "late";
  reason: string;
  timestamp: string;
}

export interface PasswordReset {
  token: string;
  email: string;
  role: "admin" | "guardian";
  expiresAt: string;
  used: boolean;
}

export type DuplicateAlertKind = "face" | "details" | "checkout";

export interface DuplicateAlert {
  id: string;
  kind: DuplicateAlertKind;
  /** Name the person entered on the blocked attempt. */
  enteredName: string;
  /** ID of the existing student the attempt matched, if any. */
  matchedStudentId: string | null;
  /** True when a logged-in admin approved registering anyway (twins, etc). */
  adminApproved: boolean;
  /** ISO timestamp of the blocked attempt. */
  timestamp: string;
}

/** A check-in/out/absence/announcement notification shown in the guardian portal. */
export interface GuardianNotification {
  id: string;
  studentId: string;
  /** The attendance record this notification belongs to, if any. */
  attendanceId: string | null;
  message: string;
  type: "checkin" | "checkout" | "absence" | "announcement" | "alert";
  timestamp: string;
  /** Whether the guardian has opened/read it. */
  read: boolean;
}

export type Session =
  | { role: "admin"; teacherId: string; teacherRole: "head" | "teacher" }
  | { role: "student"; guardianId: string; studentId: string }
  | null;

export interface MatchResult {
  student: Student | null;
  distance: number;
  /** 0..1 confidence where 1 is a perfect match. */
  confidence: number;
}

/** A nursery school class / section, tied to a physical room. */
export interface ClassRoom {
  id: string;
  /** Class / section name, e.g. "Sunflowers (0–1 yrs)". */
  name: string;
  ageGroup: string;
  /** Physical room name, e.g. "Sunflowers Room". */
  roomName: string;
  /** Teacher IDs assigned to this class. */
  teacherIds: string[];
  /** Maximum number of students enrolled. */
  maxCapacity: number;
  createdAt: string;
}

export type CapacityAlertKind = "over" | "full" | "wrongRoom" | "override";

export interface CapacityAlert {
  id: string;
  kind: CapacityAlertKind;
  /** Room / class name the alert is about. */
  roomName: string;
  /** Class ID the alert is about, if any. */
  classId: string | null;
  /** Number of children in the room at the moment of the alert, if relevant. */
  count: number | null;
  /** Student ID that triggered the alert. */
  studentId: string;
  studentName: string;
  timestamp: string;
  /** True once the room count has dropped back to / below capacity. */
  resolved: boolean;
}

/** A face the system recognizes as allowed (staff or a regular pickup person),
 *  so it does not trigger an "Unrecognized person" security alert. */
export interface KnownPerson {
  id: string;
  name: string;
  role: "staff" | "pickup";
  /** 128-d face descriptor. */
  descriptor: number[];
  /** JPEG data URL reference photo. */
  photo: string;
  note?: string;
  createdAt: string;
}

/** Snapshot of an unrecognized person captured by a classroom camera. */
export interface SecurityAlert {
  id: string;
  /** Cropped JPEG data URL around the person's face / upper body. */
  photo: string;
  /** ISO timestamp. */
  timestamp: string;
  /** Which page/camera took it, e.g. "Face Check-In", "Kiosk Check-Out". */
  source: string;
  /** "new" until a teacher reviews or dismisses it. */
  status: "new" | "reviewed" | "dismissed";
  /** Optional teacher note. */
  note?: string;
}
