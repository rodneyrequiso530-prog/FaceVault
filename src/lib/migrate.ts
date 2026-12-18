import { loadStudents, saveStudents, loadAdmin, saveAdmin, loadTeachers, saveTeachers } from "./db";
import { loadClasses, saveClasses } from "./classes";
import type { ClassRoom, Student } from "./types";

/**
 * Migrate legacy records created before the multi-guardian, emergency-info,
 * and kiosk features. Fills in missing fields with safe defaults. Called once
 * on app load from NurseryGuardApp. Idempotent: records that already have the
 * new fields are left untouched.
 */
export function migrateLegacy(): void {
  // --- students: add new fields if missing ---
  const students = loadStudents();
  let studentsChanged = false;
  const migratedStudents: Student[] = students.map((s) => {
    const hasNewFields =
      Array.isArray(s.guardianIds) &&
      typeof s.allergies === "string" &&
      typeof s.medicalNotes === "string" &&
      typeof s.doctorContact === "string" &&
      Array.isArray(s.pickupPeople);
    if (hasNewFields) return s;
    studentsChanged = true;
    return {
      ...s,
      guardianIds: Array.isArray(s.guardianIds) ? s.guardianIds : [],
      allergies: typeof s.allergies === "string" ? s.allergies : "",
      medicalNotes: typeof s.medicalNotes === "string" ? s.medicalNotes : "",
      doctorContact: typeof s.doctorContact === "string" ? s.doctorContact : "",
      pickupPeople: Array.isArray(s.pickupPeople) ? s.pickupPeople : [],
    };
  });
  if (studentsChanged) saveStudents(migratedStudents);

  // --- admin: add settings fields if missing ---
  const admin = loadAdmin();
  if (admin) {
    const needsUpdate =
      typeof admin.checkInCutoff !== "string" ||
      typeof admin.photoRetentionDays !== "number" ||
      typeof admin.kioskPin !== "string" ||
      typeof admin.inviteCode !== "string";
    if (needsUpdate) {
      saveAdmin({
        ...admin,
        checkInCutoff: typeof admin.checkInCutoff === "string" ? admin.checkInCutoff : "09:00",
        photoRetentionDays:
          typeof admin.photoRetentionDays === "number" ? admin.photoRetentionDays : 30,
        kioskPin: typeof admin.kioskPin === "string" ? admin.kioskPin : "1234",
        inviteCode: typeof admin.inviteCode === "string" ? admin.inviteCode : "SPROUTS-2026",
      });
    }
  }

  // --- TEMPORARY: promote the demo teacher herbert@gmail.com to Head Admin ---
  // Runs on every app load. If the account exists, set its role to "head" so it
  // gets the Dashboard, Teachers, Settings, Classes tabs and all students. Any
  // existing Head Admin is left as is. Remove this block before going live.
  const teachers = loadTeachers();
  const targetEmail = "herbert@gmail.com";
  const idx = teachers.findIndex((t) => t.email.trim().toLowerCase() === targetEmail);
  if (idx !== -1 && teachers[idx]!.role !== "head") {
    teachers[idx] = { ...teachers[idx]!, role: "head" };
    saveTeachers(teachers);
  }

  // --- classes: seed the default nursery classes once ---
  if (loadClasses().length === 0) {
    const defaults: Array<Omit<ClassRoom, "id" | "createdAt">> = [
      {
        name: "Sunflowers (0–1 yrs)",
        ageGroup: "0–1",
        roomName: "Sunflowers Room",
        teacherIds: [],
        maxCapacity: 12,
      },
      {
        name: "Daisies (1–2 yrs)",
        ageGroup: "1–2",
        roomName: "Daisies Room",
        teacherIds: [],
        maxCapacity: 16,
      },
      {
        name: "Bluebells (2–3 yrs)",
        ageGroup: "2–3",
        roomName: "Bluebells Room",
        teacherIds: [],
        maxCapacity: 18,
      },
      {
        name: "Tulips (3–4 yrs)",
        ageGroup: "3–4",
        roomName: "Tulips Room",
        teacherIds: [],
        maxCapacity: 20,
      },
      {
        name: "Rainbows (pre-K)",
        ageGroup: "pre-K",
        roomName: "Rainbows Room",
        teacherIds: [],
        maxCapacity: 22,
      },
    ];
    const seeded: ClassRoom[] = defaults.map((d) => ({
      ...d,
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
    }));
    saveClasses(seeded);
  }
}
