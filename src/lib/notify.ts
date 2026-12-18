/**
 * Guardian check-in/out notifications.
 *
 * In this demo (Cloud not enabled) there is no email backend, so sending is
 * simulated: the message is logged to the console and reported as "sent".
 * When Cloud is enabled, swap `sendCheckInEmail` for a real server function
 * that delivers the email — the rest of the flow stays the same.
 */

import type { Admin, Student } from "./types";

/** Build the human-readable check-in message for a guardian. */
export function buildCheckInMessage(student: Student, admin: Admin | null, at: Date): string {
  const firstName = student.fullName.trim().split(/\s+/)[0] ?? student.fullName;
  const school = admin?.schoolName ?? "school";
  const time = at.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const date = at.toLocaleDateString([], { year: "numeric", month: "long", day: "numeric" });
  return `${firstName} has checked in at ${school} at ${time} on ${date}.`;
}

/** Build the human-readable check-out message for a guardian. */
export function buildCheckOutMessage(student: Student, admin: Admin | null, at: Date): string {
  const firstName = student.fullName.trim().split(/\s+/)[0] ?? student.fullName;
  const school = admin?.schoolName ?? "school";
  const time = at.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const date = at.toLocaleDateString([], { year: "numeric", month: "long", day: "numeric" });
  return `${firstName} has been checked out of ${school} at ${time} on ${date}.`;
}

/** Build an "absent?" alert message for a guardian. */
export function buildAbsenceAlertMessage(student: Student): string {
  const firstName = student.fullName.trim().split(/\s+/)[0] ?? student.fullName;
  return `${firstName} hasn't checked in yet today. Is ${firstName} absent?`;
}

/** Build an "unauthorized pickup" alert message. */
export function buildUnauthorizedPickupMessage(student: Student, at: Date): string {
  const firstName = student.fullName.trim().split(/\s+/)[0] ?? student.fullName;
  const time = at.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  return `Alert: someone tried to pick up ${firstName} but was not on the authorized pickup list at ${time}. Please see the teacher.`;
}

/**
 * "Send" a notification email to the guardian. Returns the delivery status.
 * The photo is never attached — only a "View check-in" link to the guardian
 * portal is referenced in the console log.
 */
export async function sendCheckInEmail(
  student: Student,
  message: string,
): Promise<"sent" | "failed"> {
  if (typeof window === "undefined") return "failed";
  try {
    // eslint-disable-next-line no-console
    console.info(
      `[Nursery-Guard] Guardian email → ${student.email}\n  ${message}\n  [View] Guardian portal (login required). Photo not attached.`,
    );
    return "sent";
  } catch {
    return "failed";
  }
}

/** Send an email to every guardian linked to a student. */
export async function sendEmailToGuardians(
  student: Student,
  guardianEmails: string[],
  message: string,
): Promise<"sent" | "failed"> {
  if (typeof window === "undefined") return "failed";
  try {
    for (const email of guardianEmails) {
      // eslint-disable-next-line no-console
      console.info(`[Nursery-Guard] Guardian email → ${email}\n  ${message}`);
    }
    return "sent";
  } catch {
    return "failed";
  }
}

/** Email staff (assigned teachers and the Head Admin) about a room event. */
export async function sendStaffEmail(
  emails: string[],
  message: string,
): Promise<"sent" | "failed"> {
  if (typeof window === "undefined") return "failed";
  try {
    for (const email of emails) {
      // eslint-disable-next-line no-console
      console.info(`[Nursery-Guard] Staff email → ${email}\n  ${message}`);
    }
    return "sent";
  } catch {
    return "failed";
  }
}
