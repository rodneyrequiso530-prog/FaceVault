import { useCallback, useEffect, useRef, useState } from "react";
import { useCamera } from "@/hooks/use-camera";
import { useApp } from "@/components/app-context";
import { loadFaceApi, detectFaces, captureFrame } from "@/lib/face-engine";
import {
  findStudentMatch,
  loadStudents,
  loadAttendance,
  saveAttendance,
  addAlert,
  addNotification,
  notifyAllGuardians,
} from "@/lib/db";
import { backendConfigured, deleteAttendanceRemote, updateAttendanceRemote } from "@/lib/backend";
import { resolveFace, recordCheckIn, recordCheckOut } from "@/lib/scan-service";
import { getGuardiansForStudent } from "@/lib/guardians";
import {
  buildCheckInMessage,
  buildCheckOutMessage,
  buildUnauthorizedPickupMessage,
  sendCheckInEmail,
  sendEmailToGuardians,
} from "@/lib/notify";
import {
  recordCheckInCapacity,
  tagAttendanceRoom,
  recomputeCapacityAlerts,
} from "@/lib/room-capacity";
import type { Student, PickupPerson } from "@/lib/types";
import { useUnrecognizedWatcher } from "@/hooks/use-unrecognized-watcher";
import { CameraPrivacyNotice } from "@/components/camera-privacy-notice";
import { KioskResultCards } from "@/components/kiosk-result-cards";
import { Loader2, AlertTriangle } from "lucide-react";
import {
  CAMERA_RETRY_MS,
  RESUME_CHECKIN_MS,
  RESUME_MESSAGE_MS,
  RESUME_PICKUP_MS,
  SCAN_TICK_MS,
  toneColor,
  type LiveFace,
  type ScanResult,
} from "@/components/kiosk-scan-types";

/*
 * Kiosk scanner — the automatic, always-on face scanner used inside kiosk mode.
 *
 * Unlike the normal Check-In / Check-Out pages there are no start buttons: the
 * camera and model start on mount, the scan loop runs continuously, and after
 * each result the kiosk automatically returns to scanning (3 s for check-in /
 * short messages, 8 s for the pickup verification window). The camera restarts
 * itself if it errors out, and the screen is kept awake with the Wake Lock API.
 *
 * With a shared PHP backend configured, only the live descriptor leaves this
 * device: the matching and the attendance save both happen on the server.
 */

export function KioskScanner({
  mode,
  kioskClassName,
}: {
  mode: "checkin" | "checkout";
  kioskClassName: string | null;
}) {
  const { admin } = useApp();
  const cam = useCamera();
  const [modelState, setModelState] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [faces, setFaces] = useState<LiveFace[]>([]);
  const [result, setResult] = useState<ScanResult>(null);
  const lockedRef = useRef(false);
  const resumeTimerRef = useRef<number | null>(null);
  const loopTimerRef = useRef<number | null>(null);
  const modeRef = useRef(mode);
  const kioskRoomRef = useRef(kioskClassName);
  const adminRef = useRef(admin);

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);
  useEffect(() => {
    kioskRoomRef.current = kioskClassName;
  }, [kioskClassName]);
  useEffect(() => {
    adminRef.current = admin;
  }, [admin]);

  // Watch for unrecognized faces whenever the camera is live.
  useUnrecognizedWatcher(
    cam.videoRef,
    cam.status === "live" && modelState === "ready",
    `Kiosk ${mode === "checkin" ? "Check-In" : "Check-Out"}`,
  );

  /* ---- auto start + auto restart ---- */

  const startCamera = useCallback(async () => {
    await cam.start();
  }, [cam]);

  const ensureModel = useCallback(async () => {
    setModelState((s) => (s === "ready" ? s : "loading"));
    try {
      await loadFaceApi();
      setModelState("ready");
    } catch {
      setModelState("error");
    }
  }, []);

  // Start camera + model automatically on mount.
  useEffect(() => {
    void (async () => {
      await startCamera();
      await ensureModel();
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // If the camera stops or errors, restart it automatically.
  useEffect(() => {
    if (cam.status === "error") {
      const t = window.setTimeout(() => void startCamera(), CAMERA_RETRY_MS);
      return () => window.clearTimeout(t);
    }
    return undefined;
  }, [cam.status, startCamera]);

  // Keep the screen awake while the kiosk is open.
  useEffect(() => {
    type WakeLock = { release: () => Promise<void> };
    let lock: WakeLock | null = null;
    const request = async () => {
      try {
        const nav = navigator as Navigator & {
          wakeLock?: { request: (type: "screen") => Promise<WakeLock> };
        };
        if (nav.wakeLock) lock = await nav.wakeLock.request("screen");
      } catch {
        /* wake lock unavailable */
      }
    };
    void request();
    const onVis = () => {
      if (document.visibilityState === "visible") void request();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      if (lock) void lock.release().catch(() => undefined);
    };
  }, []);

  /* ---- auto return to scanning ---- */

  const resumeScanning = useCallback((delayMs: number) => {
    if (resumeTimerRef.current !== null) window.clearTimeout(resumeTimerRef.current);
    resumeTimerRef.current = window.setTimeout(() => {
      lockedRef.current = false;
      setResult(null);
      setFaces([]);
      resumeTimerRef.current = null;
    }, delayMs);
  }, []);

  useEffect(
    () => () => {
      if (resumeTimerRef.current !== null) window.clearTimeout(resumeTimerRef.current);
    },
    [],
  );

  /* ---- actions ---- */

  async function doCheckIn(
    student: Student,
    video: HTMLVideoElement,
    lastCheckInAt: string | null,
  ) {
    const at = new Date();
    const photo = captureFrame(video);
    const status = await sendCheckInEmail(
      student,
      buildCheckInMessage(student, adminRef.current, at),
    );
    const saved = await recordCheckIn(student.id, photo, "Kiosk Check-In", status);
    if (saved.unavailable) {
      setResult({ kind: "unavailable" });
      resumeScanning(RESUME_MESSAGE_MS);
      return;
    }
    if (saved.record) {
      const room = kioskRoomRef.current ?? student.classSection;
      tagAttendanceRoom(saved.record.id, room);
      const outcome = recordCheckInCapacity(student, kioskRoomRef.current);
      addNotification(
        student.id,
        saved.record.id,
        buildCheckInMessage(student, adminRef.current, at),
        "checkin",
      );
      setResult({ kind: "checkedIn", student, photo, at: at.toISOString(), outcome });
      resumeScanning(RESUME_CHECKIN_MS);
    } else {
      // Within the 10-minute cooldown — tell the teacher when they last checked in.
      setResult({
        kind: "alreadyIn",
        student,
        at: saved.lastAt ?? lastCheckInAt ?? at.toISOString(),
      });
      resumeScanning(RESUME_MESSAGE_MS);
    }
  }

  async function doCheckOut(
    student: Student,
    video: HTMLVideoElement,
    checkedInToday: boolean,
    checkedOutToday: boolean,
  ) {
    if (!checkedInToday) {
      setResult({ kind: "notCheckedIn", student });
      resumeScanning(RESUME_MESSAGE_MS);
      return;
    }
    if (checkedOutToday) {
      setResult({ kind: "alreadyOut", student });
      resumeScanning(RESUME_MESSAGE_MS);
      return;
    }
    const at = new Date();
    const photo = captureFrame(video);
    const guardians = getGuardiansForStudent(student.id);
    const msg = buildCheckOutMessage(student, adminRef.current, at);
    const status = await sendEmailToGuardians(
      student,
      guardians.map((g) => g.email),
      msg,
    );
    const saved = await recordCheckOut(student.id, photo, null, false, "Kiosk Check-Out", status);
    if (saved.unavailable) {
      setResult({ kind: "unavailable" });
      resumeScanning(RESUME_MESSAGE_MS);
      return;
    }
    recomputeCapacityAlerts();
    if (saved.record) {
      notifyAllGuardians(student.id, msg, "checkout", saved.record.id);
      setResult({
        kind: "verifyPickup",
        student,
        photo,
        at: at.toISOString(),
        recordId: saved.record.id,
        remoteId: saved.remoteId,
      });
      resumeScanning(RESUME_PICKUP_MS);
    } else {
      setResult({ kind: "alreadyOut", student });
      resumeScanning(RESUME_MESSAGE_MS);
    }
  }

  /** Teacher confirmed one of the authorized pickup people (or another verified adult). */
  async function confirmPickup(person: PickupPerson | null) {
    if (!result || result.kind !== "verifyPickup") return;
    const name = person ? person.name : null;
    if (result.remoteId !== null) {
      try {
        await updateAttendanceRemote({ recordId: result.remoteId, pickedUpBy: name });
      } catch {
        /* the local copy below still records who collected the child */
      }
    }
    saveAttendance(
      loadAttendance().map((a) => (a.id === result.recordId ? { ...a, pickedUpBy: name } : a)),
    );
    setResult({
      kind: "checkedOut",
      student: result.student,
      photo: result.photo,
      at: result.at,
      pickedUpBy: name,
    });
    resumeScanning(RESUME_MESSAGE_MS);
  }

  /** Teacher tapped "Not on pickup list" — undo the check-out and alert everyone. */
  async function blockPickup() {
    if (!result || result.kind !== "verifyPickup") return;
    if (result.remoteId !== null) {
      try {
        await deleteAttendanceRemote(result.remoteId);
      } catch {
        /* still undo the local copy and alert below */
      }
    }
    saveAttendance(loadAttendance().filter((a) => a.id !== result.recordId));
    recomputeCapacityAlerts();
    const guardians = getGuardiansForStudent(result.student.id);
    const alertMsg = buildUnauthorizedPickupMessage(result.student, new Date());
    void sendEmailToGuardians(
      result.student,
      guardians.map((g) => g.email),
      alertMsg,
    );
    notifyAllGuardians(result.student.id, alertMsg, "alert");
    addAlert("checkout", result.student.fullName, result.student.id);
    setResult({ kind: "blocked", student: result.student });
    resumeScanning(RESUME_MESSAGE_MS);
  }

  /* ---- continuous scan loop ---- */

  const runLoop = useCallback(async () => {
    const video = cam.videoRef.current;
    if (!video || cam.status !== "live" || modelState !== "ready" || lockedRef.current) return;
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
          label: m.student ? m.student.fullName : "Unknown",
        };
      });
      setFaces(live);

      if (!lockedRef.current && detected.length > 0) {
        const m = await resolveFace(detected[0]!.descriptor);
        if (m.unavailable) {
          lockedRef.current = true;
          setFaces([]);
          setResult({ kind: "unavailable" });
          resumeScanning(RESUME_MESSAGE_MS);
          return;
        }
        if (m.student && m.confidence > 0.45) {
          lockedRef.current = true;
          setFaces([]);
          if (modeRef.current === "checkin") await doCheckIn(m.student, video, m.lastCheckInAt);
          else await doCheckOut(m.student, video, m.checkedInToday, m.checkedOutToday);
        } else if (detected.length === 1) {
          // single unrecognized face — short message, then keep scanning
          lockedRef.current = true;
          setFaces([]);
          setResult({ kind: "unknown" });
          resumeScanning(RESUME_MESSAGE_MS);
        }
      }
    } catch {
      /* skip frame */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cam.status, cam.videoRef, modelState, resumeScanning]);

  useEffect(() => {
    if (cam.status !== "live" || modelState !== "ready") return;
    let cancelled = false;
    const tick = async () => {
      if (cancelled) return;
      await runLoop();
      if (!cancelled) loopTimerRef.current = window.setTimeout(tick, SCAN_TICK_MS);
    };
    void tick();
    return () => {
      cancelled = true;
      if (loopTimerRef.current !== null) {
        window.clearTimeout(loopTimerRef.current);
        loopTimerRef.current = null;
      }
    };
  }, [cam.status, modelState, runLoop]);

  const overlays =
    !result && cam.status === "live"
      ? faces.map((f) => ({
          x: f.box.x,
          y: f.box.y,
          width: f.box.width,
          height: f.box.height,
          label: f.label,
          tone: f.tone,
        }))
      : undefined;

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
      {/* camera — no start/stop buttons; it starts and restarts itself */}
      <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl border border-border bg-secondary shadow-inner">
        <div className="scan-grid pointer-events-none absolute inset-0 opacity-50" />
        <video
          ref={cam.videoRef}
          playsInline
          muted
          className="absolute inset-0 h-full w-full -scale-x-100 object-cover"
        />

        {overlays && overlays.length > 0 && (
          <svg
            className="pointer-events-none absolute inset-0 h-full w-full"
            viewBox="0 0 640 480"
            preserveAspectRatio="none"
          >
            {overlays.map((o, i) => (
              <g key={i}>
                <rect
                  x={o.x}
                  y={o.y}
                  width={o.width}
                  height={o.height}
                  fill="none"
                  stroke={toneColor[o.tone]}
                  strokeWidth={3}
                  rx={10}
                />
                {o.label && (
                  <text
                    x={o.x + 6}
                    y={Math.max(o.y - 8, 14)}
                    fill={toneColor[o.tone]}
                    fontSize={15}
                    fontFamily="var(--font-sans)"
                    fontWeight={700}
                  >
                    {o.label}
                  </text>
                )}
              </g>
            ))}
          </svg>
        )}

        {cam.status === "live" && (
          <div className="pointer-events-none absolute inset-x-0 top-0 h-0.5 bg-primary scanline opacity-70" />
        )}

        {cam.status !== "live" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-card p-6 text-center">
            {cam.status === "loading" && (
              <>
                <Loader2 className="h-8 w-8 animate-spin text-primary" />
                <p className="text-xl font-semibold text-foreground">Starting camera…</p>
              </>
            )}
            {cam.status === "error" && (
              <>
                <div className="flex h-16 w-16 items-center justify-center rounded-full border border-destructive bg-destructive-soft">
                  <AlertTriangle className="h-7 w-7 text-destructive" />
                </div>
                <p className="max-w-xs text-xl font-semibold text-destructive">{cam.error}</p>
                <p className="text-base text-muted-foreground">Restarting automatically…</p>
              </>
            )}
            {cam.status === "idle" && (
              <>
                <Loader2 className="h-8 w-8 animate-spin text-primary" />
                <p className="text-xl font-semibold text-foreground">Starting camera…</p>
              </>
            )}
          </div>
        )}

        {cam.status === "live" && (
          <div className="absolute left-3 top-3 flex items-center gap-2">
            <span className="flex items-center gap-1.5 rounded-full bg-card px-2.5 py-1 text-xs font-semibold uppercase tracking-wider text-primary">
              <span className="h-1.5 w-1.5 rounded-full bg-primary blink" /> Live
            </span>
          </div>
        )}
        {cam.status === "live" && modelState !== "ready" && (
          <div className="absolute right-3 top-3 flex items-center gap-1.5 rounded-full bg-card px-2.5 py-1 text-xs font-semibold text-muted-foreground">
            <Loader2 className="h-3 w-3 animate-spin" /> Loading face model…
          </div>
        )}
      </div>

      <CameraPrivacyNotice />

      <KioskResultCards
        result={result}
        mode={mode}
        onConfirmPickup={confirmPickup}
        onBlockPickup={blockPickup}
      />
    </div>
  );
}
