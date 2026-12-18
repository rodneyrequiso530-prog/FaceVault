import { useCallback, useEffect, useRef, useState } from "react";
import { useCamera } from "@/hooks/use-camera";
import { useApp } from "@/components/app-context";
import { CameraView, type OverlayTone } from "@/components/camera-view";
import { loadFaceApi, detectFaces, captureFrame } from "@/lib/face-engine";
import { findStudentMatch, loadStudents, addAlert } from "@/lib/db";
import { backendConfigured } from "@/lib/backend";
import { resolveFace, recordCheckOut } from "@/lib/scan-service";
import { getGuardiansForStudent } from "@/lib/guardians";
import {
  buildCheckOutMessage,
  buildUnauthorizedPickupMessage,
  sendEmailToGuardians,
} from "@/lib/notify";
import { notifyAllGuardians } from "@/lib/db";
import { recomputeCapacityAlerts } from "@/lib/room-capacity";
import type { Student, PickupPerson } from "@/lib/types";
import { useUnrecognizedWatcher } from "@/hooks/use-unrecognized-watcher";
import { CameraPrivacyNotice } from "@/components/camera-privacy-notice";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Loader2,
  LogOut,
  ScanSearch,
  ShieldAlert,
  CheckCircle2,
  Clock,
  RefreshCw,
  UserX,
  AlertTriangle,
} from "lucide-react";

interface LiveFace {
  tone: OverlayTone;
  box: { x: number; y: number; width: number; height: number };
  label: string;
}

type Result =
  | { kind: "matched"; student: Student; photo: string; at: string; pickedUpBy: string | null }
  | { kind: "unknown" }
  | { kind: "unavailable" }
  | { kind: "notCheckedIn"; student: Student }
  | { kind: "alreadyOut"; student: Student }
  | { kind: "blocked"; student: Student; photo: string }
  | { kind: "needPickup"; student: Student; photo: string }
  | null;

export function FaceCheckOut({
  kioskClassName = null,
  cameraSource = "Face Check-Out",
}: {
  kioskClassName?: string | null;
  cameraSource?: string;
}) {
  void kioskClassName;
  const { admin } = useApp();
  const cam = useCamera();
  const [modelState, setModelState] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [scanning, setScanning] = useState(false);
  const [faces, setFaces] = useState<LiveFace[]>([]);
  const [result, setResult] = useState<Result>(null);
  const rafRef = useRef<number | null>(null);
  const lockedRef = useRef(false);

  // Watch for unrecognized faces whenever the camera is live.
  useUnrecognizedWatcher(
    cam.videoRef,
    cam.status === "live" && modelState === "ready",
    cameraSource,
  );

  const ensureModel = useCallback(async () => {
    if (modelState === "ready") return true;
    setModelState("loading");
    try {
      await loadFaceApi();
      setModelState("ready");
      return true;
    } catch {
      setModelState("error");
      return false;
    }
  }, [modelState]);

  async function handleStart() {
    setResult(null);
    await cam.start();
    await ensureModel();
  }

  const runLoop = useCallback(async () => {
    const video = cam.videoRef.current;
    if (!video || cam.status !== "live" || lockedRef.current) return;
    try {
      const detected = await detectFaces(video);
      const remote = backendConfigured();
      const students = loadStudents();
      const live: LiveFace[] = detected.map((f) => {
        if (remote) return { tone: "neutral", box: f.box, label: "Checking…" };
        const m = findStudentMatch(f.descriptor, students);
        return {
          tone: m.student ? "match" : "unknown",
          box: f.box,
          label: m.student
            ? `${m.student.fullName} · ${(m.confidence * 100).toFixed(0)}%`
            : "Unknown",
        };
      });
      setFaces(live);

      if (!lockedRef.current && detected.length > 0) {
        const m = await resolveFace(detected[0]!.descriptor);
        if (m.unavailable) {
          lockedRef.current = true;
          setResult({ kind: "unavailable" });
          setScanning(false);
          setFaces([]);
          return;
        }
        if (m.student && m.confidence > 0.45) {
          lockedRef.current = true;
          const photo = captureFrame(video);
          if (!m.checkedInToday) {
            setResult({ kind: "notCheckedIn", student: m.student });
            setScanning(false);
            setFaces([]);
            return;
          }
          if (m.checkedOutToday) {
            setResult({ kind: "alreadyOut", student: m.student });
            setScanning(false);
            setFaces([]);
            return;
          }
          // Recognized + checked in — show pickup list for the teacher to verify.
          setResult({ kind: "needPickup", student: m.student, photo });
          setScanning(false);
          setFaces([]);
        }
      }
    } catch {
      /* skip frame */
    }
  }, [cam.status, cam.videoRef]);

  useEffect(() => {
    if (!scanning || cam.status !== "live" || modelState !== "ready") return;
    let cancelled = false;
    const tick = async () => {
      if (cancelled) return;
      await runLoop();
      if (!cancelled) rafRef.current = window.setTimeout(tick, 500);
    };
    void tick();
    return () => {
      cancelled = true;
      if (rafRef.current !== null) {
        window.clearTimeout(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [scanning, cam.status, modelState, runLoop]);

  const overlays = faces.map((f) => ({
    x: f.box.x,
    y: f.box.y,
    width: f.box.width,
    height: f.box.height,
    label: f.label,
    tone: f.tone,
  }));

  function reset() {
    lockedRef.current = false;
    setResult(null);
    setFaces([]);
  }

  function rescan() {
    reset();
    setScanning(true);
  }

  async function confirmPickup(person: PickupPerson | null) {
    if (!result || result.kind !== "needPickup") return;
    const { student, photo } = result;
    const at = new Date();
    const guardians = getGuardiansForStudent(student.id);
    const guardianEmails = guardians.map((g) => g.email);
    const msg = buildCheckOutMessage(student, admin, at);
    const status = await sendEmailToGuardians(student, guardianEmails, msg);
    const pickedUpBy = person ? person.name : null;
    const outcome = await recordCheckOut(
      student.id,
      photo,
      pickedUpBy,
      false,
      cameraSource,
      status,
    );
    if (outcome.unavailable) {
      setResult({ kind: "unavailable" });
      return;
    }
    if (!outcome.record) {
      setResult({ kind: "alreadyOut", student });
      return;
    }
    recomputeCapacityAlerts();
    notifyAllGuardians(student.id, msg, "checkout", outcome.record.id);
    setResult({ kind: "matched", student, photo, at: at.toISOString(), pickedUpBy });
  }

  async function blockPickup() {
    if (!result || result.kind !== "needPickup") return;
    const { student, photo } = result;
    const at = new Date();
    const guardians = getGuardiansForStudent(student.id);
    const guardianEmails = guardians.map((g) => g.email);
    const alertMsg = buildUnauthorizedPickupMessage(student, at);
    await sendEmailToGuardians(student, guardianEmails, alertMsg);
    notifyAllGuardians(student.id, alertMsg, "alert");
    addAlert("checkout", student.fullName, student.id);
    setResult({ kind: "blocked", student, photo });
  }

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
      <div className="space-y-3">
        <CameraView
          videoRef={cam.videoRef}
          status={cam.status}
          error={cam.error}
          onStart={handleStart}
          onStop={() => {
            setScanning(false);
            setFaces([]);
            cam.stop();
          }}
          overlays={scanning ? overlays : undefined}
        />
        <CameraPrivacyNotice />
        {!result && (
          <Button
            onClick={() => setScanning((s) => !s)}
            disabled={cam.status !== "live" || modelState !== "ready"}
            className="w-full gap-2"
            size="lg"
            variant={scanning ? "secondary" : "default"}
          >
            {scanning ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <ScanSearch className="h-4 w-4" />
            )}
            {scanning ? "Scanning… (click to stop)" : "Start face check-out"}
          </Button>
        )}
        {result?.kind === "matched" && (
          <Button onClick={rescan} variant="outline" className="w-full gap-2">
            <RefreshCw className="h-4 w-4" /> Check out another student
          </Button>
        )}
        {(result?.kind === "blocked" ||
          result?.kind === "notCheckedIn" ||
          result?.kind === "alreadyOut") && (
          <Button onClick={rescan} variant="outline" className="w-full gap-2">
            <RefreshCw className="h-4 w-4" /> Try again
          </Button>
        )}
      </div>

      <div className="space-y-4">
        {!result && (
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-border bg-card p-10 text-center">
            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-primary/10 text-primary">
              <LogOut className="h-7 w-7" />
            </span>
            <h3 className="font-display text-lg font-bold">Pickup time</h3>
            <p className="max-w-xs text-sm text-muted-foreground">
              Scan the child's face, then verify the adult against the authorized pickup list and
              tap who picked them up.
            </p>
          </div>
        )}

        {result?.kind === "needPickup" && (
          <Card className="pop-in border-primary/40">
            <CardContent className="space-y-4 p-6">
              <div className="flex items-center gap-4">
                <img
                  src={result.photo}
                  alt={`Check-out photo of ${result.student.fullName}`}
                  className="h-20 w-20 rounded-2xl border border-border object-cover"
                />
                <div>
                  <h2 className="font-display text-2xl font-bold">{result.student.fullName}</h2>
                  <p className="text-sm text-muted-foreground">{result.student.classSection}</p>
                  <p className="font-mono text-xs text-muted-foreground">ID {result.student.id}</p>
                </div>
              </div>
              <div>
                <p className="mb-2 text-sm font-bold">Who is picking up? Tap to confirm.</p>
                {result.student.pickupPeople.length === 0 ? (
                  <p className="rounded-lg bg-muted/40 p-3 text-sm text-muted-foreground">
                    No authorized pickup people on file. Verify the adult's ID before confirming.
                  </p>
                ) : (
                  <div className="grid gap-2 sm:grid-cols-2">
                    {result.student.pickupPeople.map((p) => (
                      <button
                        key={p.id}
                        onClick={() => confirmPickup(p)}
                        className="flex items-center gap-3 rounded-xl border border-border bg-card p-2.5 text-left transition-colors hover:bg-accent/30"
                      >
                        <img
                          src={p.photo || result.student.profilePhoto}
                          alt={p.name}
                          className="h-10 w-10 rounded-full border border-border object-cover"
                        />
                        <div className="min-w-0">
                          <div className="truncate text-sm font-bold">{p.name}</div>
                          <div className="truncate text-xs text-muted-foreground">
                            {p.relationship} · {p.phone || "no phone"}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => confirmPickup(null)} variant="outline" className="gap-2">
                  <CheckCircle2 className="h-4 w-4" /> Confirm other verified adult
                </Button>
                <Button onClick={blockPickup} variant="destructive" className="gap-2">
                  <ShieldAlert className="h-4 w-4" /> Not on pickup list
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {result?.kind === "matched" && (
          <Card className="pop-in border-success/40 bg-success/5">
            <CardContent className="space-y-4 p-6">
              <div className="flex items-center gap-2 font-bold text-success">
                <CheckCircle2 className="h-5 w-5" /> Checked out
              </div>
              <div className="flex items-center gap-4">
                <img
                  src={result.photo}
                  alt={`Check-out photo of ${result.student.fullName}`}
                  className="h-20 w-20 rounded-2xl border border-border object-cover"
                />
                <div>
                  <h2 className="font-display text-2xl font-bold">{result.student.fullName}</h2>
                  <p className="text-sm text-muted-foreground">{result.student.classSection}</p>
                  <p className="font-mono text-xs text-muted-foreground">ID {result.student.id}</p>
                </div>
              </div>
              <dl className="grid grid-cols-2 gap-3 text-sm">
                <div className="rounded-lg bg-card p-3">
                  <dt className="flex items-center gap-1.5 text-xs font-bold uppercase text-muted-foreground">
                    <Clock className="h-3.5 w-3.5" /> Check-out time
                  </dt>
                  <dd className="mt-1 font-bold">
                    {new Date(result.at).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </dd>
                </div>
                <div className="rounded-lg bg-card p-3">
                  <dt className="text-xs font-bold uppercase text-muted-foreground">
                    Picked up by
                  </dt>
                  <dd className="mt-1 font-bold">{result.pickedUpBy ?? "Verified adult"}</dd>
                </div>
              </dl>
              <p className="text-sm text-muted-foreground">
                Guardian notified: {result.student.parentName} ·{" "}
                {result.student.phone || "no phone on file"}
              </p>
            </CardContent>
          </Card>
        )}

        {result?.kind === "blocked" && (
          <Card className="pop-in border-destructive/40 bg-destructive/5">
            <CardContent className="flex flex-col items-center gap-3 p-8 text-center">
              <span className="flex h-14 w-14 items-center justify-center rounded-full bg-destructive/15 text-destructive">
                <ShieldAlert className="h-7 w-7" />
              </span>
              <h2 className="font-display text-xl font-bold">Check-out blocked</h2>
              <p className="max-w-xs text-sm text-muted-foreground">
                The adult was not on {result.student.fullName}'s authorized pickup list. Guardians
                and the teacher have been alerted.
              </p>
            </CardContent>
          </Card>
        )}

        {result?.kind === "notCheckedIn" && (
          <Card className="pop-in border-warning/40 bg-warning/5">
            <CardContent className="flex flex-col items-center gap-3 p-8 text-center">
              <span className="flex h-14 w-14 items-center justify-center rounded-full bg-warning/15 text-warning">
                <AlertTriangle className="h-7 w-7" />
              </span>
              <h2 className="font-display text-xl font-bold">
                {result.student.fullName} hasn't checked in today
              </h2>
              <p className="max-w-xs text-sm text-muted-foreground">
                A child must be checked in before they can be checked out.
              </p>
            </CardContent>
          </Card>
        )}

        {result?.kind === "alreadyOut" && (
          <Card className="pop-in border-muted bg-card">
            <CardContent className="flex flex-col items-center gap-3 p-8 text-center">
              <span className="flex h-14 w-14 items-center justify-center rounded-full bg-muted text-muted-foreground">
                <UserX className="h-7 w-7" />
              </span>
              <h2 className="font-display text-xl font-bold">
                {result.student.fullName} already checked out
              </h2>
              <p className="max-w-xs text-sm text-muted-foreground">No need to check out again.</p>
            </CardContent>
          </Card>
        )}

        {result?.kind === "unknown" && (
          <Card className="pop-in border-destructive/40 bg-destructive/5">
            <CardContent className="flex flex-col items-center gap-3 p-8 text-center">
              <span className="flex h-14 w-14 items-center justify-center rounded-full bg-destructive/15 text-destructive">
                <ShieldAlert className="h-7 w-7" />
              </span>
              <h2 className="font-display text-xl font-bold">Face not recognized</h2>
              <p className="max-w-xs text-sm text-muted-foreground">
                Please see the teacher at the front desk.
              </p>
            </CardContent>
          </Card>
        )}

        {result?.kind === "unavailable" && (
          <Card className="pop-in border-warning bg-warning-soft">
            <CardContent className="flex flex-col items-center gap-3 p-8 text-center">
              <span className="flex h-14 w-14 items-center justify-center rounded-full bg-card text-warning-strong">
                <AlertTriangle className="h-7 w-7" />
              </span>
              <h2 className="font-display text-xl font-bold">Unable to check registration</h2>
              <p className="max-w-sm text-sm text-foreground">Please ask a staff member.</p>
              <Button onClick={rescan} variant="outline" className="mt-1 gap-2">
                <RefreshCw className="h-4 w-4" /> Try again
              </Button>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
