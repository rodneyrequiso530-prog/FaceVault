import type { KnownPerson, SecurityAlert, Student } from "./types";
import { loadFaceApi } from "./face-engine";

/*
 * "Unrecognized person" security alerts.
 *
 * When a classroom camera sees a face that doesn't match any registered
 * student (Active or Inactive) or known person (staff / regular pickup), a
 * cropped snapshot is saved here for the teacher to review. Snapshots are
 * demo data in localStorage — see the note in the teacher portal about
 * cross-device visibility.
 */

const KNOWN_KEY = "nurseryguard.known-persons.v1";
const ALERTS_KEY = "nurseryguard.security-alerts.v1";
const MAX_ALERTS = 50;
const RETENTION_DAYS = 30;
const MATCH_THRESHOLD = 0.55;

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
    /* quota — ignore for demo */
  }
}

function euclid(a: number[], b: number[]): number {
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0);
    sum += d * d;
  }
  return Math.sqrt(sum);
}

/* ---------------- known persons ---------------- */

export function loadKnownPersons(): KnownPerson[] {
  const list = read<KnownPerson[]>(KNOWN_KEY, []);
  return Array.isArray(list) ? list : [];
}

export function saveKnownPersons(list: KnownPerson[]): void {
  write(KNOWN_KEY, list);
}

export function addKnownPerson(p: KnownPerson): void {
  saveKnownPersons([p, ...loadKnownPersons()]);
}

export function deleteKnownPerson(id: string): void {
  saveKnownPersons(loadKnownPersons().filter((k) => k.id !== id));
}

/* ---------------- security alerts ---------------- */

export function loadSecurityAlerts(): SecurityAlert[] {
  const list = read<SecurityAlert[]>(ALERTS_KEY, []);
  return Array.isArray(list) ? list : [];
}

export function saveSecurityAlerts(list: SecurityAlert[]): void {
  write(ALERTS_KEY, list);
}

export function addSecurityAlert(photo: string, source: string): SecurityAlert {
  const alert: SecurityAlert = {
    id: crypto.randomUUID(),
    photo,
    timestamp: new Date().toISOString(),
    source,
    status: "new",
  };
  let next = [alert, ...loadSecurityAlerts()];
  // auto-delete snapshots older than the retention window
  const cutoff = Date.now() - RETENTION_DAYS * 24 * 60 * 60 * 1000;
  next = next.filter((a) => new Date(a.timestamp).getTime() >= cutoff);
  // keep at most the newest MAX_ALERTS
  if (next.length > MAX_ALERTS) next = next.slice(0, MAX_ALERTS);
  saveSecurityAlerts(next);
  return alert;
}

export function setSecurityAlertStatus(id: string, status: SecurityAlert["status"]): void {
  saveSecurityAlerts(loadSecurityAlerts().map((a) => (a.id === id ? { ...a, status } : a)));
}

export function deleteSecurityAlert(id: string): void {
  saveSecurityAlerts(loadSecurityAlerts().filter((a) => a.id !== id));
}

export function clearSecurityAlerts(): void {
  saveSecurityAlerts([]);
}

export function newSecurityAlertCount(): number {
  return loadSecurityAlerts().filter((a) => a.status === "new").length;
}

/* ---------------- matching ---------------- */

/**
 * Whether a captured descriptor matches any registered student (Active OR
 * Inactive) or any known person (staff / pickup). Used to decide whether a
 * face is "unrecognized".
 */
export function matchAnyKnown(descriptor: number[], students: Student[]): boolean {
  for (const s of students) {
    for (const ref of s.descriptors) {
      if (euclid(descriptor, ref) <= MATCH_THRESHOLD) return true;
    }
  }
  for (const kp of loadKnownPersons()) {
    if (euclid(descriptor, kp.descriptor) <= MATCH_THRESHOLD) return true;
  }
  return false;
}

/* ---------------- snapshot ---------------- */

/**
 * Crop the video frame around a detected face (including upper body, so the
 * face is in context but other children aren't), resize, and JPEG-compress to
 * roughly targetKb. Returns a data URL.
 */
export function cropFaceToJpeg(
  video: HTMLVideoElement,
  box: { x: number; y: number; width: number; height: number },
  targetKb = 50,
): string {
  const vw = video.videoWidth || 640;
  const vh = video.videoHeight || 480;
  const padX = box.width * 0.7;
  const padTop = box.height * 0.4;
  const padBottom = box.height * 1.6;
  const x = Math.max(0, box.x - padX);
  const y = Math.max(0, box.y - padTop);
  const w = Math.min(vw - x, box.width + padX * 2);
  const h = Math.min(vh - y, box.height + padTop + padBottom);
  if (w <= 0 || h <= 0) return "";
  const maxW = 360;
  const scale = Math.min(1, maxW / w);
  const cw = Math.max(1, Math.round(w * scale));
  const ch = Math.max(1, Math.round(h * scale));
  const canvas = document.createElement("canvas");
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";
  ctx.drawImage(video, x, y, w, h, 0, 0, cw, ch);
  let quality = 0.7;
  let url = canvas.toDataURL("image/jpeg", quality);
  const maxLen = targetKb * 1024 * 1.37; // base64 overhead
  while (url.length > maxLen && quality > 0.25) {
    quality -= 0.1;
    url = canvas.toDataURL("image/jpeg", quality);
  }
  return url;
}

/**
 * Re-detect a face descriptor from a stored snapshot photo, so a teacher can
 * register an unrecognized face as a known person ("Add as known person") and
 * stop it from alerting again.
 */
export async function extractDescriptorFromPhoto(dataUrl: string): Promise<number[] | null> {
  const mod = await loadFaceApi();
  const img = new Image();
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error("image load failed"));
    img.src = dataUrl;
  });
  const results = await mod
    .detectAllFaces(img, new mod.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.5 }))
    .withFaceLandmarks()
    .withFaceDescriptors();
  if (!results.length) return null;
  return Array.from(results[0]!.descriptor as Float32Array);
}
