import { loadStudents } from "./db";
import type { ClassRoom } from "./types";

/*
 * Nursery-Guard class / room store.
 *
 * Classes are the source of truth for class/section names, the physical room
 * they map to, assigned teachers, and max enrolment capacity. Students store
 * their class as a `classSection` name string, so lookups here are by name.
 */

const CLASSES_KEY = "nurseryguard.classes.v1";
const KIOSK_ROOM_KEY = "nurseryguard.kiosk-room.v1";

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
    /* quota — ignore */
  }
}

export function loadClasses(): ClassRoom[] {
  const list = read<ClassRoom[]>(CLASSES_KEY, []);
  return Array.isArray(list) ? list : [];
}

export function saveClasses(list: ClassRoom[]): void {
  write(CLASSES_KEY, list);
}

export function getClass(id: string): ClassRoom | undefined {
  return loadClasses().find((c) => c.id === id);
}

export function getClassByName(name: string): ClassRoom | undefined {
  const target = name.trim().toLowerCase();
  return loadClasses().find((c) => c.name.trim().toLowerCase() === target);
}

/** Class/section names in creation order, for dropdowns everywhere. */
export function classNames(): string[] {
  return loadClasses().map((c) => c.name);
}

export function addClass(input: Omit<ClassRoom, "id" | "createdAt">): ClassRoom {
  const c: ClassRoom = {
    ...input,
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
  };
  saveClasses([...loadClasses(), c]);
  return c;
}

export function updateClass(updated: ClassRoom): ClassRoom[] {
  const next = loadClasses().map((c) => (c.id === updated.id ? updated : c));
  saveClasses(next);
  return next;
}

export function deleteClass(id: string): ClassRoom[] {
  const next = loadClasses().filter((c) => c.id !== id);
  saveClasses(next);
  return next;
}

/** Number of students currently enrolled in a class (by name). */
export function enrolledCount(className: string): number {
  return loadStudents().filter((s) => s.classSection === className).length;
}

/* ---------------- kiosk room ---------------- */

export function getKioskRoomId(): string | null {
  return read<string | null>(KIOSK_ROOM_KEY, null);
}

export function setKioskRoomId(id: string | null): void {
  write(KIOSK_ROOM_KEY, id);
}

export function getKioskClass(): ClassRoom | null {
  const id = getKioskRoomId();
  if (!id) return null;
  return getClass(id) ?? null;
}
