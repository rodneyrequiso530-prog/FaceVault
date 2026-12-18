import type { Student } from "./types";

/*
 * XAMPP / PHP backend client.
 *
 * The browser talks to a PHP REST API on the school's XAMPP machine directly
 * over HTTPS with fetch(). This app's own server/edge runtime never touches
 * MySQL, and face descriptors are only ever sent up — no endpoint returns them.
 *
 * Without a configured backend the app keeps working on local demo data.
 */

const CONFIG_KEY = "nurseryguard.backend.v2";
const LEGACY_KEY = "nurseryguard.backend.v1";

export interface BackendConfig {
  /** Base URL of the folder that contains api/, e.g. https://school.local/nursery-guard-api */
  url: string;
  /** Authorized device token (kiosk / registration device). */
  deviceToken: string;
  /** Admin session token created by api/admin_login.php. */
  adminToken: string;
  adminEmail: string;
}

const EMPTY_CONFIG: BackendConfig = {
  url: "",
  deviceToken: "",
  adminToken: "",
  adminEmail: "",
};

function clean(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export function loadBackend(): BackendConfig {
  if (typeof window === "undefined") return { ...EMPTY_CONFIG };
  try {
    const raw = window.localStorage.getItem(CONFIG_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<BackendConfig>;
      return {
        url: clean(parsed.url),
        deviceToken: clean(parsed.deviceToken),
        adminToken: clean(parsed.adminToken),
        adminEmail: clean(parsed.adminEmail),
      };
    }
    const legacy = window.localStorage.getItem(LEGACY_KEY);
    if (legacy) {
      const parsed = JSON.parse(legacy) as { url?: string; deviceToken?: string };
      const migrated: BackendConfig = {
        url: clean(parsed.url),
        deviceToken: clean(parsed.deviceToken),
        adminToken: "",
        adminEmail: "",
      };
      window.localStorage.setItem(CONFIG_KEY, JSON.stringify(migrated));
      return migrated;
    }
  } catch {
    /* unreadable storage */
  }
  return { ...EMPTY_CONFIG };
}

export function saveBackend(patch: Partial<BackendConfig>): BackendConfig {
  const current = loadBackend();
  const next: BackendConfig = {
    url: clean(patch.url ?? current.url).replace(/\/+$/, ""),
    deviceToken: clean(patch.deviceToken ?? current.deviceToken),
    adminToken: clean(patch.adminToken ?? current.adminToken),
    adminEmail: clean(patch.adminEmail ?? current.adminEmail),
  };
  if (typeof window !== "undefined") {
    window.localStorage.setItem(CONFIG_KEY, JSON.stringify(next));
  }
  return next;
}

export function backendUrl(): string {
  return loadBackend().url;
}

/** True when a URL and at least one credential (device or admin) are stored. */
export function backendConfigured(): boolean {
  const config = loadBackend();
  return Boolean(config.url && (config.deviceToken || config.adminToken));
}

/* ---------------- errors ---------------- */

export type BackendErrorCode =
  | "offline"
  | "unauthorized"
  | "rate_limited"
  | "face_duplicate"
  | "details_duplicate"
  | "student_id_taken"
  | "not_checked_in"
  | "invalid_descriptor"
  | "admin_exists"
  | "invalid_credentials"
  | "server";

export class BackendError extends Error {
  code: BackendErrorCode;
  matched: RemoteStudent | null;

  constructor(code: BackendErrorCode, message: string, matched?: RemoteStudent | null) {
    super(message);
    this.name = "BackendError";
    this.code = code;
    this.matched = matched ?? null;
  }
}

const CODE_MAP: Record<string, BackendErrorCode> = {
  invalid_token: "unauthorized",
  missing_token: "unauthorized",
  origin_not_allowed: "unauthorized",
  https_required: "unauthorized",
  rate_limited: "rate_limited",
  face_duplicate: "face_duplicate",
  details_duplicate: "details_duplicate",
  student_id_taken: "student_id_taken",
  not_checked_in: "not_checked_in",
  invalid_descriptor: "invalid_descriptor",
  admin_exists: "admin_exists",
  invalid_credentials: "invalid_credentials",
};

function mapCode(code: string | undefined, status: number): BackendErrorCode {
  if (code && CODE_MAP[code]) return CODE_MAP[code];
  if (status === 401 || status === 403) return "unauthorized";
  if (status === 429) return "rate_limited";
  return "server";
}

function defaultMessage(status: number): string {
  if (status === 401 || status === 403) return "This device is not authorized.";
  if (status === 429) return "Too many requests. Please wait a moment.";
  return `The school server replied with HTTP ${status}.`;
}

/* ---------------- transport ---------------- */

type AuthKind = "device" | "admin" | "none";

interface RequestOptions {
  method?: "GET" | "POST" | "DELETE";
  body?: unknown;
  auth?: AuthKind;
  timeoutMs?: number;
  /** Override the stored URL (used by the connection test). */
  baseUrl?: string;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  if (typeof window === "undefined") {
    throw new BackendError("offline", "The school server is only reachable from the browser.");
  }

  const config = loadBackend();
  const base = (options.baseUrl ?? config.url).replace(/\/+$/, "");
  if (!base) throw new BackendError("offline", "No backend URL is set.");

  const auth: AuthKind = options.auth ?? "device";
  const token =
    auth === "admin"
      ? config.adminToken
      : auth === "none"
        ? ""
        : config.deviceToken || config.adminToken;
  if (auth !== "none" && !token) {
    throw new BackendError(
      "unauthorized",
      "This device is not authorized. Ask the Head Admin to authorize it.",
    );
  }

  const headers: Record<string, string> = {};
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers["Authorization"] = `Bearer ${token}`;

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), options.timeoutMs ?? 8000);
  const init: RequestInit = {
    method: options.method ?? (options.body === undefined ? "GET" : "POST"),
    headers,
    mode: "cors",
    cache: "no-store",
    signal: controller.signal,
  };
  if (options.body !== undefined) init.body = JSON.stringify(options.body);

  let response: Response;
  try {
    response = await fetch(`${base}${path}`, init);
  } catch {
    throw new BackendError("offline", "Unable to reach the school server.");
  } finally {
    window.clearTimeout(timer);
  }

  let payload: Record<string, unknown> = {};
  try {
    payload = (await response.json()) as Record<string, unknown>;
  } catch {
    payload = {};
  }

  if (payload["ok"] === true) return payload as T;

  const error = (payload["error"] ?? {}) as {
    code?: string;
    message?: string;
    matched?: RemoteStudent | null;
  };
  throw new BackendError(
    mapCode(error.code, response.status),
    error.message ?? defaultMessage(response.status),
    error.matched ?? null,
  );
}

/* ---------------- remote shapes ---------------- */

export interface RemotePickupPerson {
  id?: string;
  name: string;
  photo?: string;
  relationship?: string;
  phone?: string;
}

export interface RemoteStudent {
  id: string;
  fullName: string;
  classSection: string;
  status?: string;
  profilePhoto?: string;
  birthdate?: string;
  parentName?: string;
  phone?: string;
  email?: string;
  address?: string;
  emergencyContact?: string;
  createdAt?: string;
  pickupPeople?: RemotePickupPerson[];
}

export interface RegisterPayload {
  student: {
    id: string;
    fullName: string;
    birthdate: string;
    classSection: string;
    parentName: string;
    phone: string;
    email: string;
    address: string;
    emergencyContact: string;
    consentAt: string;
    profilePhoto: string;
  };
  descriptors: number[][];
  pickupPeople: RemotePickupPerson[];
}

export interface RemoteDevice {
  id: number;
  name: string;
  kind: "kiosk" | "registration";
  createdAt: string;
  lastSeenAt: string | null;
  revoked: boolean;
}

export interface RemoteConflict {
  studentId: string;
  kind: string;
  details: string;
}

export interface RemoteImportResult {
  imported: number;
  skipped: number;
  flagged: number;
  conflicts: RemoteConflict[];
}

export interface RemoteMatch {
  student: RemoteStudent | null;
  distance: number;
  confidence: number;
  checkedInToday: boolean;
  checkedOutToday: boolean;
  lastCheckInAt: string | null;
}

export interface RemoteAttendanceResult {
  duplicate: boolean;
  record: { id: number; timestamp: string } | null;
  lastCheckInAt: string | null;
  lastCheckOutAt: string | null;
}

/** Turn a server student payload into the app's Student shape (no descriptors). */
export function remoteToStudent(remote: RemoteStudent): Student {
  return {
    id: remote.id,
    fullName: remote.fullName,
    birthdate: remote.birthdate ?? "",
    classSection: remote.classSection,
    parentName: remote.parentName ?? "",
    phone: remote.phone ?? "",
    email: remote.email ?? "",
    address: remote.address ?? "",
    emergencyContact: remote.emergencyContact ?? "",
    passwordHash: "",
    descriptors: [],
    profilePhoto: remote.profilePhoto ?? "",
    status: remote.status === "inactive" ? "inactive" : "active",
    createdAt: remote.createdAt ?? new Date().toISOString(),
    guardianIds: [],
    allergies: "",
    medicalNotes: "",
    doctorContact: "",
    pickupPeople: (remote.pickupPeople ?? []).map((person, index) => ({
      id: person.id ?? `remote-${index}`,
      name: person.name,
      photo: person.photo ?? "",
      relationship: person.relationship ?? "",
      phone: person.phone ?? "",
    })),
  };
}

/* ---------------- connection + admin ---------------- */

export async function pingBackend(url: string): Promise<{ service: string; version: string }> {
  const cleanUrl = url.trim().replace(/\/+$/, "");
  if (!cleanUrl) throw new BackendError("offline", "Enter the backend URL first.");
  const data = await request<{ service?: string; version?: string }>("/api/ping.php", {
    auth: "none",
    baseUrl: cleanUrl,
    timeoutMs: 6000,
  });
  return {
    service: String(data.service ?? "nursery-guard"),
    version: String(data.version ?? "1.0.0"),
  };
}

export async function adminSetup(email: string, password: string): Promise<void> {
  await request("/api/admin_setup.php", {
    body: { email: email.trim().toLowerCase(), password },
    auth: "none",
  });
}

export async function adminLogin(email: string, password: string): Promise<{ email: string }> {
  const data = await request<{ token?: string; admin?: { email?: string } }>(
    "/api/admin_login.php",
    { body: { email: email.trim().toLowerCase(), password }, auth: "none" },
  );
  const token = String(data.token ?? "");
  const adminEmail = String(data.admin?.email ?? email.trim().toLowerCase());
  if (!token) throw new BackendError("server", "The server did not return a session token.");
  saveBackend({ adminToken: token, adminEmail });
  return { email: adminEmail };
}

export function adminSignOut(): void {
  saveBackend({ adminToken: "", adminEmail: "" });
}

export async function listDevices(): Promise<RemoteDevice[]> {
  const data = await request<{ devices?: RemoteDevice[] }>("/api/devices.php", { auth: "admin" });
  return Array.isArray(data.devices) ? data.devices : [];
}

export async function createDevice(
  name: string,
  kind: "kiosk" | "registration",
): Promise<{ device: RemoteDevice; token: string }> {
  const data = await request<{ device?: RemoteDevice; token?: string }>("/api/devices.php", {
    body: { name, kind },
    auth: "admin",
  });
  const token = String(data.token ?? "");
  if (!token) throw new BackendError("server", "The server did not return a device token.");
  const device: RemoteDevice = data.device ?? {
    id: 0,
    name,
    kind,
    createdAt: new Date().toISOString(),
    lastSeenAt: null,
    revoked: false,
  };
  return { device, token };
}

export async function revokeDevice(id: number): Promise<void> {
  await request(`/api/devices.php?id=${encodeURIComponent(String(id))}`, {
    method: "DELETE",
    auth: "admin",
  });
}

/* ---------------- registration ---------------- */

export async function registerStudentRemote(
  payload: RegisterPayload & { override?: boolean },
): Promise<RemoteStudent | null> {
  const data = await request<{ student?: RemoteStudent | null }>("/api/register.php", {
    body: {
      student: payload.student,
      descriptors: payload.descriptors,
      pickupPeople: payload.pickupPeople,
      override: payload.override === true,
    },
    auth: "device",
    timeoutMs: 20000,
  });
  return data.student ?? null;
}

/* ---------------- scanning ---------------- */

export async function matchFaceRemote(descriptor: number[]): Promise<RemoteMatch> {
  const data = await request<{
    student?: RemoteStudent | null;
    distance?: number;
    confidence?: number;
    checkedInToday?: boolean;
    checkedOutToday?: boolean;
    lastCheckInAt?: string | null;
  }>("/api/match.php", { body: { descriptor }, auth: "device", timeoutMs: 8000 });

  return {
    student: data.student ?? null,
    distance: Number(data.distance ?? 1),
    confidence: Number(data.confidence ?? 0),
    checkedInToday: data.checkedInToday === true,
    checkedOutToday: data.checkedOutToday === true,
    lastCheckInAt: data.lastCheckInAt ?? null,
  };
}

export async function recordAttendanceRemote(input: {
  studentId: string;
  type: "checkin" | "checkout";
  device: string;
  photo: string;
  pickedUpBy?: string | null;
  notOnList?: boolean;
}): Promise<RemoteAttendanceResult> {
  const data = await request<{
    duplicate?: boolean;
    record?: { id?: number; timestamp?: string } | null;
    lastCheckInAt?: string | null;
    lastCheckOutAt?: string | null;
  }>("/api/attendance.php", {
    body: {
      studentId: input.studentId,
      type: input.type,
      device: input.device,
      photo: input.photo,
      pickedUpBy: input.pickedUpBy ?? null,
      notOnList: input.notOnList === true,
    },
    auth: "device",
    timeoutMs: 15000,
  });

  const record = data.record
    ? {
        id: Number(data.record.id ?? 0),
        timestamp: String(data.record.timestamp ?? new Date().toISOString()),
      }
    : null;

  return {
    duplicate: data.duplicate === true || record === null,
    record,
    lastCheckInAt: data.lastCheckInAt ?? null,
    lastCheckOutAt: data.lastCheckOutAt ?? null,
  };
}

/** Set who picked the child up on an already saved check-out. */
export async function updateAttendanceRemote(input: {
  recordId: number;
  pickedUpBy: string | null;
}): Promise<void> {
  await request("/api/attendance.php", {
    body: { action: "update", recordId: input.recordId, pickedUpBy: input.pickedUpBy },
    auth: "device",
  });
}

/** Remove a saved check-out (used when the adult is not on the pickup list). */
export async function deleteAttendanceRemote(recordId: number): Promise<void> {
  await request(`/api/attendance.php?id=${encodeURIComponent(String(recordId))}`, {
    method: "DELETE",
    auth: "device",
  });
}

/* ---------------- import (Head Admin) ---------------- */

export async function importStudentsRemote(
  payloads: RegisterPayload[],
  note: string,
): Promise<RemoteImportResult> {
  const data = await request<{
    imported?: number;
    skipped?: number;
    flagged?: number;
    conflicts?: RemoteConflict[];
  }>("/api/import.php", {
    body: {
      note,
      students: payloads.map((payload) => ({
        ...payload.student,
        descriptors: payload.descriptors,
        pickupPeople: payload.pickupPeople,
      })),
    },
    auth: "admin",
    timeoutMs: 30000,
  });

  return {
    imported: Number(data.imported ?? 0),
    skipped: Number(data.skipped ?? 0),
    flagged: Number(data.flagged ?? 0),
    conflicts: Array.isArray(data.conflicts) ? data.conflicts : [],
  };
}
