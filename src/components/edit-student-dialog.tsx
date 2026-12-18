import { useState } from "react";
import { useCamera } from "@/hooks/use-camera";
import { CameraView } from "@/components/camera-view";
import { loadFaceApi, detectSingleFace, captureFrame } from "@/lib/face-engine";
import {
  updateStudent,
  findFaceDuplicate,
  addAlert,
  hashPassword,
  isStudentIdTaken,
} from "@/lib/db";
import { classNames } from "@/lib/classes";
import { updateGuardianEmail, getGuardiansForStudent } from "@/lib/guardians";
import type { Student, PickupPerson } from "@/lib/types";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogClose,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Loader2,
  Camera,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  ShieldAlert,
  KeyRound,
} from "lucide-react";

export function EditStudentDialog({
  student,
  onClose,
  onSaved,
}: {
  student: Student;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState({
    id: student.id,
    fullName: student.fullName,
    birthdate: student.birthdate,
    classSection: student.classSection,
    parentName: student.parentName,
    phone: student.phone,
    email: student.email,
    address: student.address,
    emergencyContact: student.emergencyContact,
    status: student.status,
    allergies: student.allergies,
    medicalNotes: student.medicalNotes,
    doctorContact: student.doctorContact,
  });
  const [pickupPeople, setPickupPeople] = useState<PickupPerson[]>(student.pickupPeople);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recaptureOpen, setRecaptureOpen] = useState(false);
  // Optional new guardian password. Empty = leave the existing one unchanged.
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordChanged, setPasswordChanged] = useState(false);
  const hasPassword = Boolean(student.passwordHash);

  function set<K extends keyof typeof form>(key: K, value: string) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  async function handleSave() {
    setError(null);
    if (!form.fullName.trim() || !form.email.trim() || !form.parentName.trim()) {
      setError("Name, guardian name and email are required.");
      return;
    }
    const sid = form.id.trim();
    if (!sid) {
      setError("Student ID is required.");
      return;
    }
    if (!/^[A-Za-z0-9-]+$/.test(sid)) {
      setError("Student ID can only contain letters, numbers and dashes.");
      return;
    }
    if (isStudentIdTaken(sid, student.id)) {
      setError("This Student ID is already used by another student.");
      return;
    }
    // If the teacher is setting a new password, validate it.
    let passwordHash = student.passwordHash;
    if (newPassword) {
      if (newPassword.length < 6) {
        setError("Choose a guardian password of at least 6 characters.");
        return;
      }
      if (newPassword !== confirmPassword) {
        setError("The two password fields do not match.");
        return;
      }
      passwordHash = await hashPassword(newPassword);
    } else if (!hasPassword) {
      setError(
        'This guardian has no password yet. Set one under "Set guardian password" so they can sign in.',
      );
      return;
    }
    setBusy(true);
    try {
      const oldEmail = student.email;
      updateStudent({
        ...student,
        ...form,
        id: sid,
        fullName: form.fullName.trim(),
        parentName: form.parentName.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        address: form.address.trim(),
        emergencyContact: form.emergencyContact.trim(),
        allergies: form.allergies,
        medicalNotes: form.medicalNotes,
        doctorContact: form.doctorContact,
        passwordHash,
        pickupPeople,
      });
      // keep the guardian's login email in sync
      if (oldEmail.trim().toLowerCase() !== form.email.trim().toLowerCase()) {
        updateGuardianEmail(oldEmail, form.email.trim());
      }
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save changes.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Dialog open onOpenChange={(o) => !o && onClose()}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="font-display">Edit student</DialogTitle>
            <DialogDescription>
              Update {student.fullName}'s details or recapture their face photos.
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Student ID" required>
              <Input
                value={form.id}
                onChange={(e) => set("id", e.target.value)}
                placeholder="NG-2026-0001"
                className="font-mono"
              />
            </Field>
            <Field label="Full name" required>
              <Input value={form.fullName} onChange={(e) => set("fullName", e.target.value)} />
            </Field>
            <Field label="Birthdate">
              <Input
                type="date"
                value={form.birthdate}
                onChange={(e) => set("birthdate", e.target.value)}
              />
            </Field>
            <Field label="Class">
              <select
                value={form.classSection}
                onChange={(e) => set("classSection", e.target.value)}
                className="h-9 w-full rounded-md border border-input bg-input px-3 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {classNames().map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Status">
              <select
                value={form.status}
                onChange={(e) => set("status", e.target.value)}
                className="h-9 w-full rounded-md border border-input bg-input px-3 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </Field>
            <Field label="Guardian name" required>
              <Input value={form.parentName} onChange={(e) => set("parentName", e.target.value)} />
            </Field>
            <Field label="Phone">
              <Input value={form.phone} onChange={(e) => set("phone", e.target.value)} />
            </Field>
            <Field label="Email" required>
              <Input
                type="email"
                value={form.email}
                onChange={(e) => set("email", e.target.value)}
              />
            </Field>
            <Field label="Emergency contact">
              <Input
                value={form.emergencyContact}
                onChange={(e) => set("emergencyContact", e.target.value)}
              />
            </Field>
            <div className="sm:col-span-2">
              <Field label="Home address">
                <Textarea
                  value={form.address}
                  onChange={(e) => set("address", e.target.value)}
                  className="min-h-[60px]"
                />
              </Field>
            </div>
          </div>

          {/* emergency & medical info */}
          <div className="rounded-xl border border-warning/30 bg-warning/5 p-3">
            <p className="mb-2 flex items-center gap-2 text-sm font-bold text-warning">
              Emergency & medical
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Allergies">
                <Input
                  value={form.allergies}
                  onChange={(e) => set("allergies", e.target.value)}
                  placeholder="e.g. peanuts, dairy"
                />
              </Field>
              <Field label="Doctor contact">
                <Input
                  value={form.doctorContact}
                  onChange={(e) => set("doctorContact", e.target.value)}
                  placeholder="Dr. Lee · (555) 010-9090"
                />
              </Field>
              <div className="sm:col-span-2">
                <Field label="Medical notes">
                  <Textarea
                    value={form.medicalNotes}
                    onChange={(e) => set("medicalNotes", e.target.value)}
                    className="min-h-[60px]"
                    placeholder="Asthma inhaler, medications, etc."
                  />
                </Field>
              </div>
            </div>
          </div>

          {/* authorized pickup people */}
          <PickupPeopleEditor
            people={pickupPeople}
            studentPhoto={student.profilePhoto}
            onChange={setPickupPeople}
          />

          <div className="flex items-center justify-between rounded-xl border border-border bg-muted/40 p-3">
            <div className="text-sm">
              <p className="font-bold">Face data</p>
              <p className="text-muted-foreground">
                {student.descriptors.length} face descriptor
                {student.descriptors.length === 1 ? "" : "s"} on file.
              </p>
            </div>
            <Button variant="outline" className="gap-2" onClick={() => setRecaptureOpen(true)}>
              <Camera className="h-4 w-4" /> Recapture face
            </Button>
          </div>

          <div className="rounded-xl border border-border bg-muted/40 p-3">
            <div className="flex items-center justify-between gap-3">
              <div className="text-sm">
                <p className="flex items-center gap-2 font-bold">
                  <KeyRound className="h-4 w-4 text-primary" /> Guardian password
                </p>
                <p className="text-muted-foreground">
                  {hasPassword
                    ? passwordChanged
                      ? "A new password will be set when you save."
                      : "Set a new password if the guardian forgot theirs."
                    : "This guardian has no password yet — set one so they can sign in."}
                </p>
              </div>
              {!passwordChanged && (
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-2"
                  onClick={() => setPasswordChanged(true)}
                >
                  <KeyRound className="h-4 w-4" />
                  {hasPassword ? "Set guardian password" : "Set password"}
                </Button>
              )}
            </div>

            {passwordChanged && (
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <Field label="New password" required>
                  <Input
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="At least 6 characters"
                    autoComplete="new-password"
                  />
                </Field>
                <Field label="Confirm password" required>
                  <Input
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                    autoComplete="new-password"
                  />
                </Field>
                {hasPassword && (
                  <div className="sm:col-span-2">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setNewPassword("");
                        setConfirmPassword("");
                        setPasswordChanged(false);
                      }}
                    >
                      Cancel password change
                    </Button>
                  </div>
                )}
              </div>
            )}
          </div>

          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2.5 text-sm text-destructive">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline">Cancel</Button>
            </DialogClose>
            <Button onClick={handleSave} disabled={busy} className="gap-2">
              {busy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <CheckCircle2 className="h-4 w-4" />
              )}
              Save changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {recaptureOpen && (
        <RecaptureDialog
          student={student}
          onClose={() => setRecaptureOpen(false)}
          onSaved={onSaved}
        />
      )}
    </>
  );
}

function RecaptureDialog({
  student,
  onClose,
  onSaved,
}: {
  student: Student;
  onClose: () => void;
  onSaved: () => void;
}) {
  const cam = useCamera();
  const [capturing, setCapturing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [snapshots, setSnapshots] = useState<string[]>([]);
  const [descriptors, setDescriptors] = useState<number[][]>([]);
  const [block, setBlock] = useState<{ matchedStudent: Student } | null>(null);

  async function handleStart() {
    await cam.start();
    try {
      await loadFaceApi();
    } catch {
      /* model may already be loaded */
    }
  }

  async function handleCapture() {
    if (!cam.videoRef.current || cam.status !== "live") return;
    setCapturing(true);
    setError(null);
    try {
      const face = await detectSingleFace(cam.videoRef.current);
      if (!face) {
        setError("No face detected. Center the face and try again.");
        return;
      }
      const photo = captureFrame(cam.videoRef.current);
      setSnapshots((p) => [...p, photo]);
      setDescriptors((p) => [...p, face.descriptor]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Capture failed.");
    } finally {
      setCapturing(false);
    }
  }

  async function handleSave() {
    if (descriptors.length < 3) {
      setError("Capture all 3 photos before saving.");
      return;
    }
    // Block if the new face already belongs to a different student.
    for (const d of descriptors) {
      const dup = findFaceDuplicate(d, [student.id]);
      if (dup.student) {
        addAlert("face", student.fullName, dup.student.id);
        setBlock({ matchedStudent: dup.student });
        return;
      }
    }
    setBlock(null);
    setBusy(true);
    setError(null);
    try {
      updateStudent({
        ...student,
        descriptors,
        profilePhoto: snapshots[0] ?? student.profilePhoto,
      });
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save face data.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(o) => {
        if (!o) {
          cam.stop();
          onClose();
        }
      }}
    >
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-display">Recapture {student.fullName}'s face</DialogTitle>
          <DialogDescription>Capture 3 fresh photos to update the face data.</DialogDescription>
        </DialogHeader>

        <CameraView
          videoRef={cam.videoRef}
          status={cam.status}
          error={cam.error}
          onStart={handleStart}
          onStop={cam.stop}
        />

        <div className="flex items-center justify-between">
          <span className="text-sm font-bold">Photos ({snapshots.length}/3)</span>
          <Button
            onClick={handleCapture}
            disabled={cam.status !== "live" || capturing || snapshots.length >= 3}
            size="sm"
            className="gap-2"
          >
            {capturing ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Camera className="h-4 w-4" />
            )}
            {snapshots.length >= 3 ? "Done" : `Capture ${snapshots.length + 1}`}
          </Button>
        </div>

        {snapshots.length > 0 && (
          <div className="grid grid-cols-3 gap-2">
            {snapshots.map((p, i) => (
              <div key={i} className="relative overflow-hidden rounded-lg border border-border">
                <img src={p} alt={`Snap ${i + 1}`} className="aspect-square w-full object-cover" />
                <button
                  onClick={() => {
                    setSnapshots((prev) => prev.filter((_, idx) => idx !== i));
                    setDescriptors((prev) => prev.filter((_, idx) => idx !== i));
                  }}
                  className="absolute right-1 top-1 rounded-full bg-card p-1 text-destructive"
                  aria-label="Remove"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        {error && !block && (
          <div className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2.5 text-sm text-destructive">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {block && (
          <div className="space-y-2 rounded-xl border border-destructive/40 bg-destructive/5 p-4 text-sm text-destructive">
            <div className="flex items-start gap-2.5">
              <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" />
              <div className="space-y-1">
                <p className="font-bold">
                  This face is already registered to another student account. Each student can only
                  have one account. Please see the teacher.
                </p>
                <p className="font-medium">
                  Matched: {block.matchedStudent.fullName} · {block.matchedStudent.classSection}{" "}
                  <span className="font-mono text-xs">({block.matchedStudent.id})</span>
                </p>
              </div>
            </div>
            <Button variant="outline" size="sm" onClick={() => setBlock(null)}>
              Go back
            </Button>
          </div>
        )}

        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => {
              cam.stop();
              onClose();
            }}
          >
            Cancel
          </Button>
          <Button
            onClick={handleSave}
            disabled={busy || descriptors.length < 3 || !!block}
            className="gap-2"
          >
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <CheckCircle2 className="h-4 w-4" />
            )}
            Save face data
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Field({
  label,
  required,
  children,
}: {
  label: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="grid gap-1.5">
      <Label>
        {label}
        {required && <span className="text-destructive"> *</span>}
      </Label>
      {children}
    </div>
  );
}

function PickupPeopleEditor({
  people,
  studentPhoto,
  onChange,
}: {
  people: PickupPerson[];
  studentPhoto: string;
  onChange: (p: PickupPerson[]) => void;
}) {
  const [name, setName] = useState("");
  const [relationship, setRelationship] = useState("");
  const [phone, setPhone] = useState("");

  function add() {
    if (!name.trim()) return;
    onChange([
      ...people,
      {
        id: crypto.randomUUID(),
        name: name.trim(),
        photo: studentPhoto,
        relationship: relationship.trim(),
        phone: phone.trim(),
      },
    ]);
    setName("");
    setRelationship("");
    setPhone("");
  }

  return (
    <div className="rounded-xl border border-border bg-muted/40 p-3">
      <p className="mb-2 text-sm font-bold">Authorized pickup people</p>
      {people.length > 0 && (
        <ul className="mb-3 space-y-2">
          {people.map((p) => (
            <li
              key={p.id}
              className="flex items-center gap-3 rounded-lg border border-border bg-card p-2"
            >
              <img
                src={p.photo || studentPhoto}
                alt={p.name}
                className="h-9 w-9 rounded-full border border-border object-cover"
              />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-bold">{p.name}</div>
                <div className="truncate text-xs text-muted-foreground">
                  {p.relationship || "—"} · {p.phone || "no phone"}
                </div>
              </div>
              <button
                onClick={() => onChange(people.filter((x) => x.id !== p.id))}
                className="text-xs font-bold text-destructive hover:underline"
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="grid gap-2 sm:grid-cols-3">
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name" />
        <Input
          value={relationship}
          onChange={(e) => setRelationship(e.target.value)}
          placeholder="Relationship"
        />
        <Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Phone" />
      </div>
      <Button variant="outline" size="sm" onClick={add} className="mt-2 gap-2">
        Add pickup person
      </Button>
    </div>
  );
}
