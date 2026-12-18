import { useEffect, useMemo, useRef, useState } from "react";
import { useCamera } from "@/hooks/use-camera";
import { CameraView } from "@/components/camera-view";
import { loadFaceApi, detectSingleFace, captureFrame } from "@/lib/face-engine";
import {
  generateStudentId,
  isStudentIdTaken,
  loadStudents,
  findDetailsDuplicate,
  findFaceDuplicate,
  addAlert,
} from "@/lib/db";
import { upsertGuardianForStudent } from "@/lib/guardians";
import { loadClasses, getClassByName } from "@/lib/classes";
import { logCapacityOverride } from "@/lib/room-capacity";
import { backendConfigured } from "@/lib/backend";
import { describeSaveFailure, saveRegistration } from "@/lib/registration-service";
import { Field, RegistrationSuccess } from "@/components/registration-parts";
import type { Student } from "@/lib/types";
import { useApp } from "@/components/app-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Camera,
  RefreshCw,
  RotateCcw,
  Baby,
  ShieldAlert,
} from "lucide-react";

// Class list is dynamic (managed by the Head Admin) — loaded at runtime.

interface Capture {
  descriptor: number[];
  photo: string;
}

export function StudentRegistration() {
  const { navigate, session, hydrated } = useApp();
  const isHead = session?.role === "admin" && session.teacherRole === "head";
  const isAdmin = session?.role === "admin";
  const cam = useCamera();
  const [modelState, setModelState] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [modelError, setModelError] = useState<string | null>(null);
  const [captures, setCaptures] = useState<Capture[]>([]);
  const [capturing, setCapturing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [consent, setConsent] = useState(false);
  const [done, setDone] = useState<{
    id: string;
    name: string;
    savedToDatabase: boolean;
  } | null>(null);
  // Set when a Head Admin approves a duplicate on purpose (twins).
  const overrideRef = useRef(false);
  // Pending duplicate block: when set, registration is blocked until an admin
  // approves (twins) or the guardian changes the details/face.
  const [block, setBlock] = useState<{
    kind: "face" | "details";
    matchedStudent: Student | null;
  } | null>(null);
  // Pending capacity block: the chosen class is full. Non-admins are blocked;
  // a Head Admin may override (twins / late enrolment) and register anyway.
  const [capacityBlock, setCapacityBlock] = useState<{
    className: string;
    enrolled: number;
    capacity: number;
  } | null>(null);

  const classList = useMemo(() => (hydrated ? loadClasses() : []), [hydrated]);

  const [form, setForm] = useState({
    studentId: "",
    fullName: "",
    birthdate: "",
    classSection: "",
    parentName: "",
    phone: "",
    email: "",
    address: "",
    emergencyContact: "",
    password: "",
    confirmPassword: "",
  });

  // Default the class to the first available once classes have loaded.
  useEffect(() => {
    if (!form.classSection && classList.length > 0) {
      setForm((f) => ({ ...f, classSection: classList[0]!.name }));
    }
  }, [classList, form.classSection]);

  // Pre-fill the Student ID with the next auto-generated (unused) ID.
  useEffect(() => {
    if (hydrated && !form.studentId) {
      setForm((f) => (f.studentId ? f : { ...f, studentId: generateStudentId() }));
    }
  }, [hydrated, form.studentId]);

  async function ensureModel() {
    if (modelState === "ready") return true;
    setModelState("loading");
    setModelError(null);
    try {
      await loadFaceApi();
      setModelState("ready");
      return true;
    } catch (err) {
      setModelError(err instanceof Error ? err.message : "Failed to load face models.");
      setModelState("error");
      return false;
    }
  }

  async function handleStart() {
    await cam.start();
    await ensureModel();
  }

  function set<K extends keyof typeof form>(key: K, value: string) {
    setForm((f) => ({ ...f, [key]: value }));
    clearBlock();
  }

  async function handleCapture() {
    if (!cam.videoRef.current || cam.status !== "live") return;
    const ok = await ensureModel();
    if (!ok) return;
    setCapturing(true);
    setError(null);
    try {
      const face = await detectSingleFace(cam.videoRef.current);
      if (!face) {
        setError("No face detected. Center the child's face in the frame and try again.");
        return;
      }
      const photo = captureFrame(cam.videoRef.current);
      if (!photo) {
        setError("Could not capture a photo from the camera.");
        return;
      }
      setCaptures((prev) => [...prev, { descriptor: face.descriptor, photo }]);
      clearBlock();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Capture failed.");
    } finally {
      setCapturing(false);
    }
  }

  function retake(index: number) {
    setCaptures((prev) => prev.filter((_, i) => i !== index));
  }

  function resetAll() {
    setCaptures([]);
    setError(null);
    clearBlock();
  }

  // Clear any pending block whenever the form or captures change.
  function clearBlock() {
    if (block) setBlock(null);
  }

  async function runDuplicateChecks(): Promise<boolean> {
    setBlock(null);
    // Details duplicate: same full name + birthdate (any status).
    const detailsDup = findDetailsDuplicate(form.fullName, form.birthdate);
    if (detailsDup) {
      addAlert("details", form.fullName.trim(), detailsDup.id);
      setBlock({ kind: "details", matchedStudent: detailsDup });
      return false;
    }
    // Face duplicate: any captured descriptor matches an existing student.
    for (const c of captures) {
      const faceDup = findFaceDuplicate(c.descriptor);
      if (faceDup.student) {
        addAlert("face", form.fullName.trim(), faceDup.student.id);
        setBlock({ kind: "face", matchedStudent: faceDup.student });
        return false;
      }
    }
    return true;
  }

  async function persistStudent() {
    const result = await saveRegistration({
      studentId: form.studentId,
      fullName: form.fullName,
      birthdate: form.birthdate,
      classSection: form.classSection,
      parentName: form.parentName,
      phone: form.phone,
      email: form.email,
      address: form.address,
      emergencyContact: form.emergencyContact,
      password: form.password,
      descriptors: captures.map((c) => c.descriptor),
      profilePhoto: captures[0]!.photo,
      override: overrideRef.current,
    });
    overrideRef.current = false;
    setDone({
      id: result.student.id,
      name: result.student.fullName,
      savedToDatabase: result.savedToDatabase,
    });
  }

  /** Turn a backend failure into the same block / error UI used in demo mode. */
  function handleSaveError(err: unknown) {
    const failure = describeSaveFailure(err, form.fullName);
    if (failure.kind === "block") {
      setBlock({ kind: failure.blockKind, matchedStudent: failure.matched });
      return;
    }
    setError(failure.message);
  }

  async function handleSubmit() {
    setError(null);
    if (!form.fullName.trim() || !form.birthdate || !form.parentName.trim()) {
      setError("Student name, birthdate and guardian name are required.");
      return;
    }
    const sid = form.studentId.trim();
    if (!sid) {
      setError("Student ID is required.");
      return;
    }
    if (!/^[A-Za-z0-9-]+$/.test(sid)) {
      setError("Student ID can only contain letters, numbers and dashes.");
      return;
    }
    if (!backendConfigured() && isStudentIdTaken(sid)) {
      setError("This Student ID is already used by another student.");
      return;
    }
    if (!form.email.trim() || !form.password) {
      setError("Guardian email and a password are required to create the account.");
      return;
    }
    if (form.password.length < 6) {
      setError("Choose a guardian password of at least 6 characters.");
      return;
    }
    if (form.password !== form.confirmPassword) {
      setError("The two password fields do not match.");
      return;
    }
    if (!consent) {
      setError("Please tick the consent box to enroll this child.");
      return;
    }
    if (captures.length < 3) {
      setError("Please capture all 3 face photos before submitting.");
      return;
    }
    if (
      !backendConfigured() &&
      loadStudents().some((s) => s.email.toLowerCase() === form.email.trim().toLowerCase())
    ) {
      setError("A student account already exists with that guardian email.");
      return;
    }
    // Duplicate checks — block before saving anything. With a shared database
    // the server runs the same checks, so only run the local ones in demo mode.
    if (!backendConfigured()) {
      const ok = await runDuplicateChecks();
      if (!ok) return;
    }
    // Capacity check — block registration into a full class.
    const cls = getClassByName(form.classSection);
    if (cls) {
      const enrolled = loadStudents().filter((s) => s.classSection === cls.name).length;
      if (enrolled >= cls.maxCapacity) {
        setCapacityBlock({ className: cls.name, enrolled, capacity: cls.maxCapacity });
        return;
      }
    }
    setCapacityBlock(null);
    setSubmitting(true);
    try {
      await persistStudent();
    } catch (err) {
      handleSaveError(err);
    } finally {
      setSubmitting(false);
    }
  }

  // Head Admin overrides a full class (twins / late enrolment). Logs the override.
  async function handleCapacityOverride() {
    if (!capacityBlock) return;
    setCapacityBlock(null);
    setSubmitting(true);
    try {
      await persistStudent();
      // Log the override after the student is saved.
      const saved = loadStudents().find((s) => s.fullName.trim() === form.fullName.trim());
      if (saved) logCapacityOverride(saved);
    } catch (err) {
      handleSaveError(err);
    } finally {
      setSubmitting(false);
    }
  }

  // Admin approves registering anyway (twins, etc). Logs the approval.
  async function handleAdminApprove() {
    if (!block) return;
    addAlert(block.kind, form.fullName.trim(), block.matchedStudent?.id ?? null, true);
    setBlock(null);
    // Tell the shared database to accept this duplicate on purpose (twins).
    overrideRef.current = true;
    setSubmitting(true);
    try {
      await persistStudent();
    } catch (err) {
      overrideRef.current = false;
      handleSaveError(err);
    } finally {
      setSubmitting(false);
    }
  }

  if (done) {
    return (
      <RegistrationSuccess
        id={done.id}
        name={done.name}
        savedToDatabase={done.savedToDatabase}
        onCheckIn={() => navigate("checkin")}
        onPortal={() => navigate("admin")}
      />
    );
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      {/* camera / captures */}
      <div className="space-y-3">
        <CameraView
          videoRef={cam.videoRef}
          status={cam.status}
          error={cam.error}
          onStart={handleStart}
          onStop={cam.stop}
        />

        <div className="rounded-xl border border-border bg-card p-3 text-sm">
          <div className="mb-2 flex items-center justify-between">
            <span className="font-bold">Face photos ({captures.length}/3)</span>
            {captures.length > 0 && (
              <button
                onClick={resetAll}
                className="inline-flex items-center gap-1 text-xs font-bold text-muted-foreground hover:text-destructive"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Retake all
              </button>
            )}
          </div>

          {captures.length < 3 ? (
            <Button
              onClick={handleCapture}
              disabled={cam.status !== "live" || capturing}
              className="w-full gap-2"
              size="lg"
            >
              {capturing ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Camera className="h-4 w-4" />
              )}
              {capturing ? "Capturing…" : `Capture photo ${captures.length + 1} of 3`}
            </Button>
          ) : (
            <p className="flex items-center gap-2 rounded-lg bg-success/10 px-3 py-2 text-sm font-semibold text-success">
              <CheckCircle2 className="h-4 w-4" /> All 3 photos captured.
            </p>
          )}

          {captures.length > 0 && (
            <div className="mt-3 grid grid-cols-3 gap-2">
              {captures.map((c, i) => (
                <div
                  key={i}
                  className="group relative overflow-hidden rounded-lg border border-border"
                >
                  <img
                    src={c.photo}
                    alt={`Photo ${i + 1}`}
                    className="aspect-square w-full object-cover"
                  />
                  <button
                    onClick={() => retake(i)}
                    className="absolute inset-0 flex items-center justify-center bg-background/70 opacity-0 transition-opacity group-hover:opacity-100"
                  >
                    <span className="inline-flex items-center gap-1 rounded-full bg-card px-2.5 py-1 text-xs font-bold text-destructive shadow">
                      <RefreshCw className="h-3.5 w-3.5" /> Retake
                    </span>
                  </button>
                  <span className="absolute bottom-1 left-1 rounded bg-card px-1.5 py-0.5 text-xs font-bold">
                    #{i + 1}
                  </span>
                </div>
              ))}
            </div>
          )}

          <p className="mt-3 text-xs text-muted-foreground">
            Tip: turn the child slightly between shots — front, then a little left, then right.
          </p>
        </div>
      </div>

      {/* form */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 font-display">
            <Baby className="h-5 w-5 text-primary" /> Student registration
          </CardTitle>
          <CardDescription>
            Fill in the child's details, capture 3 face photos, and create their account.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Student full name" required>
              <Input
                value={form.fullName}
                onChange={(e) => set("fullName", e.target.value)}
                placeholder="Jamie Rivera"
              />
            </Field>
            <Field label="Birthdate" required>
              <Input
                type="date"
                value={form.birthdate}
                onChange={(e) => set("birthdate", e.target.value)}
              />
            </Field>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Class / section">
              <select
                value={form.classSection}
                onChange={(e) => {
                  set("classSection", e.target.value);
                  setCapacityBlock(null);
                }}
                className="h-9 w-full rounded-md border border-input bg-input px-3 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {classList.length === 0 && <option value="">No classes available</option>}
                {classList.map((c) => {
                  const enrolled = loadStudents().filter((s) => s.classSection === c.name).length;
                  const full = enrolled >= c.maxCapacity;
                  return (
                    <option key={c.id} value={c.name} disabled={full && !isAdmin}>
                      {c.name} — {enrolled}/{c.maxCapacity}
                      {full ? " (Full)" : ""}
                    </option>
                  );
                })}
              </select>
            </Field>
            <Field label="Student ID" required>
              <Input
                value={form.studentId}
                onChange={(e) => set("studentId", e.target.value)}
                placeholder="NG-2026-0001"
                className="font-mono"
              />
            </Field>
          </div>

          <div className="my-1 h-px bg-border" />

          <Field label="Parent / guardian name" required>
            <Input
              value={form.parentName}
              onChange={(e) => set("parentName", e.target.value)}
              placeholder="Maria Rivera"
            />
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Phone">
              <Input
                value={form.phone}
                onChange={(e) => set("phone", e.target.value)}
                placeholder="(555) 010-1234"
              />
            </Field>
            <Field label="Email" required>
              <Input
                type="email"
                value={form.email}
                onChange={(e) => set("email", e.target.value)}
                placeholder="maria@example.com"
              />
            </Field>
          </div>

          <Field label="Home address">
            <Textarea
              value={form.address}
              onChange={(e) => set("address", e.target.value)}
              placeholder="123 Garden Lane, Springfield"
              className="min-h-[64px]"
            />
          </Field>

          <Field label="Emergency contact">
            <Input
              value={form.emergencyContact}
              onChange={(e) => set("emergencyContact", e.target.value)}
              placeholder="Carlos Rivera · (555) 010-5678"
            />
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Guardian password (for login)" required>
              <Input
                type="password"
                value={form.password}
                onChange={(e) => set("password", e.target.value)}
                placeholder="Create a password"
                autoComplete="new-password"
              />
            </Field>
            <Field label="Confirm password" required>
              <Input
                type="password"
                value={form.confirmPassword}
                onChange={(e) => set("confirmPassword", e.target.value)}
                placeholder="Re-enter password"
                autoComplete="new-password"
              />
            </Field>
          </div>

          <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-border bg-muted/30 p-3">
            <Checkbox
              checked={consent}
              onCheckedChange={(v) => setConsent(v === true)}
              className="mt-0.5"
            />
            <span className="text-sm text-muted-foreground">
              I am the parent/guardian and I consent to storing this child's photo and face data for
              school attendance and security.
            </span>
          </label>

          {error && !block && (
            <div className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2.5 text-sm text-destructive">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {capacityBlock && (
            <div className="space-y-3 rounded-xl border border-warning/50 bg-warning/10 p-4">
              <div className="flex items-start gap-2.5 text-sm text-warning">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
                <div className="space-y-1">
                  <p className="font-bold text-foreground">
                    This class is full. Please see the teacher.
                  </p>
                  <p className="text-muted-foreground">
                    {capacityBlock.className} · {capacityBlock.enrolled}/{capacityBlock.capacity}{" "}
                    students enrolled.
                  </p>
                </div>
              </div>
              {isHead && (
                <div className="flex flex-wrap gap-2">
                  <Button
                    onClick={handleCapacityOverride}
                    disabled={submitting}
                    size="sm"
                    className="gap-2"
                  >
                    <CheckCircle2 className="h-4 w-4" /> Register anyway (override)
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => setCapacityBlock(null)}>
                    Go back
                  </Button>
                </div>
              )}
            </div>
          )}

          {block && (
            <div className="space-y-3 rounded-xl border border-destructive/40 bg-destructive/5 p-4">
              <div className="flex items-start gap-2.5 text-sm text-destructive">
                <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" />
                <div className="space-y-1">
                  <p className="font-bold">
                    {block.kind === "face"
                      ? "This face is already registered to an existing student account. Each student can only have one account. Please see the teacher."
                      : "A student with this name and birthdate is already registered. Please see the teacher."}
                  </p>
                  {isAdmin && block.matchedStudent && (
                    <p className="font-medium">
                      Matched: {block.matchedStudent.fullName} · {block.matchedStudent.classSection}{" "}
                      <span className="font-mono text-xs">({block.matchedStudent.id})</span>
                    </p>
                  )}
                </div>
              </div>
              {isAdmin && (
                <div className="flex flex-wrap gap-2">
                  <Button
                    onClick={handleAdminApprove}
                    disabled={submitting}
                    className="gap-2"
                    size="sm"
                  >
                    {submitting ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <CheckCircle2 className="h-4 w-4" />
                    )}
                    Register anyway
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => setBlock(null)}>
                    Go back
                  </Button>
                </div>
              )}
            </div>
          )}

          <Button
            onClick={handleSubmit}
            disabled={submitting || captures.length < 3 || !!block}
            className="w-full gap-2"
            size="lg"
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <CheckCircle2 className="h-4 w-4" />
            )}
            {submitting ? "Creating account…" : "Register student"}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
