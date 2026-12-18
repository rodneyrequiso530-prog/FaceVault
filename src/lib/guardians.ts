import type { Guardian, Student } from "./types";
import {
  loadGuardians,
  saveGuardians,
  getGuardian,
  getStudent,
  updateStudent,
  hashPassword,
  getGuardiansForStudent as dbGetGuardiansForStudent,
  getStudentsForGuardian as dbGetStudentsForGuardian,
} from "./db";

export { getGuardianByEmail } from "./db";

export function getGuardiansForStudent(studentId: string): Guardian[] {
  return dbGetGuardiansForStudent(studentId);
}

export function getStudentsForGuardian(guardianId: string): Student[] {
  return dbGetStudentsForGuardian(guardianId);
}

export function linkGuardianToStudent(guardianId: string, studentId: string): void {
  const guards = loadGuardians();
  const g = guards.find((x) => x.id === guardianId);
  if (!g) return;
  if (!g.studentIds.includes(studentId)) g.studentIds.push(studentId);
  saveGuardians(guards);
  const s = getStudent(studentId);
  if (s && !s.guardianIds.includes(guardianId)) {
    updateStudent({ ...s, guardianIds: [...s.guardianIds, guardianId] });
  }
}

export function unlinkGuardianFromStudent(guardianId: string, studentId: string): void {
  const guards = loadGuardians();
  const g = guards.find((x) => x.id === guardianId);
  if (!g) return;
  g.studentIds = g.studentIds.filter((sid) => sid !== studentId);
  saveGuardians(guards);
  const s = getStudent(studentId);
  if (s) updateStudent({ ...s, guardianIds: s.guardianIds.filter((gid) => gid !== guardianId) });
}

export function addGuardian(g: Guardian): Guardian[] {
  const next = [...loadGuardians(), g];
  saveGuardians(next);
  return next;
}

export function updateGuardian(updated: Guardian): Guardian[] {
  const guards = loadGuardians();
  const next = guards.map((g) => (g.id === updated.id ? updated : g));
  saveGuardians(next);
  return next;
}

/** Create a guardian + link to a student, or reuse an existing guardian by email. */
export async function upsertGuardianForStudent(
  studentId: string,
  name: string,
  email: string,
  phone: string,
  password: string,
): Promise<Guardian> {
  const existing = loadGuardians().find(
    (g) => g.email.trim().toLowerCase() === email.trim().toLowerCase(),
  );
  if (existing) {
    if (!existing.studentIds.includes(studentId)) existing.studentIds.push(studentId);
    if (password) existing.passwordHash = await hashPassword(password);
    existing.name = name || existing.name;
    existing.phone = phone || existing.phone;
    saveGuardians(loadGuardians().map((g) => (g.id === existing.id ? existing : g)));
    const s = getStudent(studentId);
    if (s && !s.guardianIds.includes(existing.id)) {
      updateStudent({ ...s, guardianIds: [...s.guardianIds, existing.id] });
    }
    return existing;
  }
  const g: Guardian = {
    id: crypto.randomUUID(),
    name,
    email: email.trim(),
    phone,
    passwordHash: await hashPassword(password),
    studentIds: [studentId],
    createdAt: new Date().toISOString(),
  };
  addGuardian(g);
  const s = getStudent(studentId);
  if (s) updateStudent({ ...s, guardianIds: [...s.guardianIds, g.id] });
  return g;
}

/** Update a guardian's login email (e.g. when the teacher edits the student email). */
export function updateGuardianEmail(oldEmail: string, newEmail: string): void {
  const guards = loadGuardians();
  let changed = false;
  for (const g of guards) {
    if (g.email.trim().toLowerCase() === oldEmail.trim().toLowerCase()) {
      g.email = newEmail.trim();
      changed = true;
    }
  }
  if (changed) saveGuardians(guards);
}
