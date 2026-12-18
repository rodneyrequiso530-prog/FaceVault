import type { Teacher } from "./types";
import { loadTeachers, saveTeachers, hashPassword } from "./db";

export { getTeacher, getTeacherByEmail, addTeacher, updateTeacher, deleteTeacher } from "./db";

export async function createTeacher(
  name: string,
  email: string,
  password: string,
  role: "head" | "teacher",
  assignedClasses: string[] = [],
): Promise<Teacher> {
  const teacher: Teacher = {
    id: crypto.randomUUID(),
    name: name.trim(),
    email: email.trim(),
    passwordHash: await hashPassword(password),
    role,
    assignedClasses,
    createdAt: new Date().toISOString(),
  };
  const next = [...loadTeachers(), teacher];
  saveTeachers(next);
  return teacher;
}
