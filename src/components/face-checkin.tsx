import { useCallback, useEffect, useRef, useState } from "react";
import { useCamera } from "@/hooks/use-camera";
import { useApp } from "@/components/app-context";
import { CameraView, type OverlayTone } from "@/components/camera-view";
import { loadFaceApi, detectFaces, captureFrame } from "@/lib/face-engine";
import { findStudentMatch, loadStudents, addNotification } from "@/lib/db";
import { backendConfigured } from "@/lib/backend";
import { resolveFace, recordCheckIn } from "@/lib/scan-service";
import { buildCheckInMessage, sendCheckInEmail } from "@/lib/notify";
import {
  recordCheckInCapacity,
  tagAttendanceRoom,
  type CapacityOutcome,
} from "@/lib/room-capacity";
import type { Student } from "@/lib/types";
import { useUnrecognizedWatcher } from "@/hooks/use-unrecognized-watcher";
import { CameraPrivacyNotice } from "@/components/camera-privacy-notice";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Loader2,
  ScanFace,
  ScanSearch,
  ShieldAlert,
  CheckCircle2,
  Clock,
  RefreshCw,
  AlertTriangle,
} from "lucide-react";

interface LiveFace {
  tone: OverlayTone;
  box: { x: number; y: number; width: number; height: number };
  label: string;
}

export function FaceCheckIn({
  kioskClassName = null,
  cameraSource = "Face Check-In",
}: {
  kioskClassName?: string | null;
  cameraSource?: string;
}) {
  const { admin } = useApp();
  const cam = useCamera();
  const [modelState, setModelState] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [scanning, setScanning] = useState(false);
  const [faces, setFaces] = useState<LiveFace[]>([]);
  const [result, setResult] = useState<
    | {
        kind: "matched";
        student: Student;
        photo: string;
        confidence: number;
        at: string;
        outcome: CapacityOutcome | null;
      }
    | { kind: "unknown" }
    | { kind: "unavailable" }
    | null
  >(null);
  const rafRef = useRef<number | null>(null);
  const lockedRef = useRef(false);

  /** Class name of the kiosk room, or null when not running at a kiosk. */
  const kioskRoom = kioskClassName ?? null;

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
          const at = new Date();
          const photo = captureFrame(video);
          const status = await sendCheckInEmail(
            m.student,
            buildCheckInMessage(m.student, admin, at),
          );
          const outcome = await recordCheckIn(
            m.student.id,
            photo,
            kioskRoom ?? m.student.classSection,
            status,
          );
          if (outcome.unavailable) {
            setResult({ kind: "unavailable" });
            setScanning(false);
            setFaces([]);
            return;
          }
          if (outcome.record) {
            const room = kioskRoom ?? m.student.classSection;
            tagAttendanceRoom(outcome.record.id, room);
            const capacity = recordCheckInCapacity(m.student, kioskRoom);
            addNotification(
              m.student.id,
              outcome.record.id,
              buildCheckInMessage(m.student, admin, at),
              "checkin",
            );
            setResult({
              kind: "matched",
              student: m.student,
              photo,
              confidence: m.confidence,
              at: at.toISOString(),
              outcome: capacity,
            });
          } else {
            // Within the 10-minute cooldown — no new record. Still surface the
            // recognized student so the teacher sees who is at the door.
            setResult({
              kind: "matched",
              student: m.student,
              photo,
              confidence: m.confidence,
              at: at.toISOString(),
              outcome: null,
            });
          }
          setScanning(false);
          setFaces([]);
        } else if (m.student === null && detected.length === 1) {
          // single unrecognized face — surface once
          if (!result || result.kind !== "unknown") {
            setResult({ kind: "unknown" });
          }
        }
      }
    } catch {
      /* skip frame */
    }
  }, [cam.status, cam.videoRef, result, admin, kioskRoom]);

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
            {scanning ? "Scanning… (click to stop)" : "Start face check-in"}
          </Button>
        )}
        {result?.kind === "matched" && (
          <Button onClick={rescan} variant="outline" className="w-full gap-2">
            <RefreshCw className="h-4 w-4" /> Check in another student
          </Button>
        )}
      </div>

      <div className="space-y-4">
        {!result && (
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-border bg-card p-10 text-center">
            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-primary/10 text-primary">
              <ScanFace className="h-7 w-7" />
            </span>
            <h3 className="font-display text-lg font-bold">Ready at the door</h3>
            <p className="max-w-xs text-sm text-muted-foreground">
              Start the camera, then scan. When a registered student steps into frame, they're
              checked in automatically.
            </p>
          </div>
        )}

        {result?.kind === "matched" && (
          <Card className="pop-in border-success/40 bg-success/5">
            <CardContent className="space-y-4 p-6">
              <div className="flex items-center gap-2 font-bold text-success">
                <CheckCircle2 className="h-5 w-5" /> Checked in
              </div>
              <div className="flex items-center gap-4">
                <div className="relative">
                  <img
                    src={result.photo}
                    alt={`Check-in photo of ${result.student.fullName}`}
                    className="h-20 w-20 rounded-2xl border border-border object-cover"
                  />
                  <span className="absolute -bottom-2 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-card px-2 py-0.5 text-xs font-bold text-muted-foreground shadow">
                    Check-in photo
                  </span>
                </div>
                <div>
                  <h2 className="font-display text-2xl font-bold">{result.student.fullName}</h2>
                  <p className="text-sm text-muted-foreground">{result.student.classSection}</p>
                  <p className="font-mono text-xs text-muted-foreground">ID {result.student.id}</p>
                </div>
              </div>
              <dl className="grid grid-cols-2 gap-3 text-sm">
                <div className="rounded-lg bg-card p-3">
                  <dt className="flex items-center gap-1.5 text-xs font-bold uppercase text-muted-foreground">
                    <Clock className="h-3.5 w-3.5" /> Check-in time
                  </dt>
                  <dd className="mt-1 font-bold">
                    {new Date(result.at).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </dd>
                </div>
                <div className="rounded-lg bg-card p-3">
                  <dt className="text-xs font-bold uppercase text-muted-foreground">Confidence</dt>
                  <dd className="mt-1 font-bold text-success">
                    {(result.confidence * 100).toFixed(0)}%
                  </dd>
                </div>
              </dl>
              {result.outcome?.wrongRoom && (
                <div className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2.5 text-sm text-destructive">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    {result.student.fullName} belongs to {result.outcome.className}, not this room (
                    {result.outcome.roomName}).
                  </span>
                </div>
              )}
              {result.outcome?.over && (
                <div className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2.5 text-sm font-bold text-destructive">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    {result.outcome.roomName} is over capacity: {result.outcome.count}/
                    {result.outcome.capacity}. A teacher has been alerted.
                  </span>
                </div>
              )}
              {result.outcome?.full && !result.outcome.over && (
                <div className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2.5 text-sm font-bold text-warning">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    {result.outcome.roomName} is full: {result.outcome.count}/
                    {result.outcome.capacity}.
                  </span>
                </div>
              )}
              <p className="text-sm text-muted-foreground">
                Guardian: {result.student.parentName} · {result.student.phone || "no phone on file"}
              </p>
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
              <Button onClick={rescan} variant="outline" className="mt-1 gap-2">
                <RefreshCw className="h-4 w-4" /> Try again
              </Button>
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
