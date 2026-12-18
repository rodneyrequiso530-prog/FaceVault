import { addAlert, addStudent, hashPassword } from "./db";
import { upsertGuardianForStudent } from "./guardians";
import { BackendError, backendConfigured, registerStudentRemote, remoteToStudent } from "./backend";
import type { Student } from "./types";

/*
 * Registration save path.
 *
 * With a shared PHP + MySQL backend configured, the student, their face
 * descriptors and their pickup people are written to the database first and
 * the local copy is only kept afterwards. Without one, the app saves to local
 * demo storage exactly as before.
 */

export interface RegistrationInput {
  studentId: string;
  fullName: string;
  birthdate: string;
  classSection: string;
  parentName: string;
  phone: string;
  email: string;
  address: string;
  emergencyContact: string;
  password: string;
  descriptors: number[][];
  profilePhoto: string;
  /** Admin approved a duplicate on purpose (twins). */
  override: boolean;
}

export interface RegistrationResult {
  student: Student;
  savedToDatabase: boolean;
}

export async function saveRegistration(input: RegistrationInput): Promise<RegistrationResult> {
  const passwordHash = await hashPassword(input.password);
  const student: Student = {
    id: input.studentId.trim(),
    fullName: input.fullName.trim(),
    birthdate: input.birthdate,
    classSection: input.classSection,
    parentName: input.parentName.trim(),
    phone: input.phone.trim(),
    email: input.email.trim(),
    address: input.address.trim(),
    emergencyContact: input.emergencyContact.trim(),
    passwordHash,
    descriptors: input.descriptors,
    profilePhoto: input.profilePhoto,
    status: "active",
    createdAt: new Date().toISOString(),
    guardianIds: [],
    allergies: "",
    medicalNotes: "",
    doctorContact: "",
    pickupPeople: [],
  };

  const useBackend = backendConfigured();
  if (useBackend) {
    await registerStudentRemote({
      student: {
        id: student.id,
        fullName: student.fullName,
        birthdate: student.birthdate,
        classSection: student.classSection,
        parentName: student.parentName,
        phone: student.phone,
        email: student.email,
        address: student.address,
        emergencyContact: student.emergencyContact,
        consentAt: new Date().toISOString(),
        profilePhoto: student.profilePhoto,
      },
      descriptors: input.descriptors,
      pickupPeople: student.pickupPeople,
      override: input.override,
    });
  }

  // Keep a local copy so this browser's dashboard and attendance log list them.
  addStudent(student);
  await upsertGuardianForStudent(
    student.id,
    input.parentName.trim(),
    input.email.trim(),
    input.phone.trim(),
    input.password,
  );

  return { student, savedToDatabase: useBackend };
}

export type SaveFailure =
  | { kind: "block"; blockKind: "face" | "details"; matched: Student | null }
  | { kind: "error"; message: string };

/** Map a save failure onto the registration screen's block / error UI. */
export function describeSaveFailure(error: unknown, enteredName: string): SaveFailure {
  if (error instanceof BackendError) {
    if (error.code === "face_duplicate" || error.code === "details_duplicate") {
      const matched = error.matched ? remoteToStudent(error.matched) : null;
      const blockKind = error.code === "face_duplicate" ? "face" : "details";
      addAlert(blockKind, enteredName.trim(), matched?.id ?? null);
      return { kind: "block", blockKind, matched };
    }
    return { kind: "error", message: error.message };
  }
  return {
    kind: "error",
    message: error instanceof Error ? error.message : "Could not save the student.",
  };
}
