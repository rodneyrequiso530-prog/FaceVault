import type { Announcement, AbsenceReply, GuardianNotification } from "./types";
import {
  loadNotifications,
  saveNotifications,
  loadAnnouncements,
  saveAnnouncements,
  loadAbsenceReplies,
  getGuardian,
  getStudentsForGuardian,
} from "./db";

export function getNotificationsForGuardian(guardianId: string): GuardianNotification[] {
  const g = getGuardian(guardianId);
  if (!g) return [];
  return loadNotifications()
    .filter((n) => g.studentIds.includes(n.studentId))
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp));
}

export function getUnreadCountForGuardian(guardianId: string): number {
  const g = getGuardian(guardianId);
  if (!g) return 0;
  return loadNotifications().filter((n) => g.studentIds.includes(n.studentId) && !n.read).length;
}

export function markAllNotificationsReadForGuardian(guardianId: string): void {
  const g = getGuardian(guardianId);
  if (!g) return;
  const next = loadNotifications().map((n) =>
    g.studentIds.includes(n.studentId) ? { ...n, read: true } : n,
  );
  saveNotifications(next);
}

export function getAnnouncementsForGuardian(guardianId: string): Announcement[] {
  const g = getGuardian(guardianId);
  if (!g) return [];
  const students = getStudentsForGuardian(guardianId);
  const classes = new Set(students.map((s) => s.classSection));
  return loadAnnouncements()
    .filter((a) => a.scope === "school" || classes.has(a.scope))
    .sort((x, y) => y.timestamp.localeCompare(x.timestamp));
}

export function markAnnouncementRead(id: string, guardianId: string): void {
  const next = loadAnnouncements().map((a) =>
    a.id === id && !a.readBy.includes(guardianId) ? { ...a, readBy: [...a.readBy, guardianId] } : a,
  );
  saveAnnouncements(next);
}

export function getUnreadAnnouncementCount(guardianId: string): number {
  return getAnnouncementsForGuardian(guardianId).filter((a) => !a.readBy.includes(guardianId))
    .length;
}

export function getAbsenceReply(studentId: string, date: string): AbsenceReply | undefined {
  return loadAbsenceReplies().find((r) => r.studentId === studentId && r.date === date);
}
