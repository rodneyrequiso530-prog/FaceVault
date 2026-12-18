import { useCallback, useEffect, useState } from "react";
import {
  BackendError,
  adminLogin,
  adminSetup,
  adminSignOut,
  backendConfigured,
  backendUrl,
  createDevice,
  importStudentsRemote,
  listDevices,
  loadBackend,
  pingBackend,
  revokeDevice,
  saveBackend,
  type RegisterPayload,
  type RemoteConflict,
  type RemoteDevice,
} from "@/lib/backend";
import { loadStudents } from "@/lib/db";
import type { Student } from "@/lib/types";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Loader2,
  PlugZap,
  ShieldCheck,
  Tablet,
  Trash2,
  Upload,
} from "lucide-react";

/*
 * Head Admin panel for the shared PHP + MySQL backend (/xampp-backend).
 *
 * Everything here is stored in this browser's localStorage: the Backend URL,
 * this device's token and the API admin session token.
 */

type Tone = "idle" | "ok" | "error" | "busy";

function toPayload(student: Student): RegisterPayload {
  return {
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
      consentAt: student.createdAt || new Date().toISOString(),
      profilePhoto: student.profilePhoto,
    },
    descriptors: student.descriptors,
    pickupPeople: student.pickupPeople,
  };
}

function errorMessage(error: unknown): string {
  if (error instanceof BackendError) return error.message;
  if (error instanceof Error) return error.message;
  return "Something went wrong.";
}

export function BackendPanel() {
  const [url, setUrl] = useState("");
  const [deviceToken, setDeviceToken] = useState("");
  const [adminEmail, setAdminEmail] = useState("");
  const [signedInAs, setSignedInAs] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [status, setStatus] = useState<{ tone: Tone; message: string }>({
    tone: "idle",
    message: "",
  });

  const [devices, setDevices] = useState<RemoteDevice[]>([]);
  const [deviceName, setDeviceName] = useState("");
  const [deviceKind, setDeviceKind] = useState<"registration" | "kiosk">("kiosk");
  const [newToken, setNewToken] = useState("");

  const [importResult, setImportResult] = useState<{
    imported: number;
    skipped: number;
    flagged: number;
    conflicts: RemoteConflict[];
  } | null>(null);
  const [importing, setImporting] = useState(false);

  const refreshDevices = useCallback(async () => {
    try {
      setDevices(await listDevices());
    } catch {
      setDevices([]);
    }
  }, []);

  useEffect(() => {
    const config = loadBackend();
    setUrl(config.url);
    setDeviceToken(config.deviceToken);
    setAdminEmail(config.adminEmail);
    setSignedInAs(config.adminToken ? config.adminEmail : "");
  }, []);

  useEffect(() => {
    if (signedInAs) void refreshDevices();
  }, [signedInAs, refreshDevices]);

  function saveConnection() {
    saveBackend({ url: url.trim(), deviceToken: deviceToken.trim() });
    setStatus({ tone: "ok", message: "Saved on this device." });
  }

  async function testConnection() {
    setStatus({ tone: "busy", message: "Testing…" });
    try {
      const info = await pingBackend(url.trim());
      setStatus({
        tone: "ok",
        message: `Connected to ${info.service} ${info.version}.`,
      });
    } catch (error) {
      setStatus({ tone: "error", message: errorMessage(error) });
    }
  }

  async function handleAdminAuth(mode: "setup" | "login") {
    setStatus({ tone: "busy", message: mode === "setup" ? "Creating…" : "Signing in…" });
    try {
      saveBackend({ url: url.trim() });
      if (mode === "setup") {
        await adminSetup(email.trim(), password);
      }
      await adminLogin(email.trim(), password);
      setSignedInAs(email.trim().toLowerCase());
      setPassword("");
      setStatus({ tone: "ok", message: "Signed in to the school database." });
      await refreshDevices();
    } catch (error) {
      setStatus({ tone: "error", message: errorMessage(error) });
    }
  }

  function handleSignOut() {
    adminSignOut();
    setSignedInAs("");
    setDevices([]);
    setStatus({ tone: "idle", message: "Signed out of the school database." });
  }

  async function handleCreateDevice() {
    if (!deviceName.trim()) {
      setStatus({ tone: "error", message: "Give the device a name first." });
      return;
    }
    setStatus({ tone: "busy", message: "Creating device token…" });
    try {
      const created = await createDevice(deviceName.trim(), deviceKind);
      setNewToken(created.token);
      setDeviceName("");
      setStatus({
        tone: "ok",
        message: "Device authorized. Copy the token now — it is shown once.",
      });
      await refreshDevices();
    } catch (error) {
      setStatus({ tone: "error", message: errorMessage(error) });
    }
  }

  async function handleRevoke(id: number) {
    setStatus({ tone: "busy", message: "Revoking…" });
    try {
      await revokeDevice(id);
      setStatus({ tone: "ok", message: "Device revoked." });
      await refreshDevices();
    } catch (error) {
      setStatus({ tone: "error", message: errorMessage(error) });
    }
  }

  async function handleImport() {
    const students = loadStudents();
    if (students.length === 0) {
      setStatus({ tone: "error", message: "This browser has no students to import." });
      return;
    }
    setImporting(true);
    setImportResult(null);
    setStatus({ tone: "busy", message: `Importing ${students.length} student(s)…` });
    const totals = { imported: 0, skipped: 0, flagged: 0, conflicts: [] as RemoteConflict[] };
    try {
      for (let index = 0; index < students.length; index += 20) {
        const chunk = students.slice(index, index + 20);
        const result = await importStudentsRemote(
          chunk.map(toPayload),
          "Import from browser demo storage",
        );
        totals.imported += result.imported;
        totals.skipped += result.skipped;
        totals.flagged += result.flagged;
        totals.conflicts.push(...result.conflicts);
      }
      setImportResult(totals);
      setStatus({
        tone: "ok",
        message: `Imported ${totals.imported}, skipped ${totals.skipped}, flagged ${totals.flagged}.`,
      });
    } catch (error) {
      setStatus({ tone: "error", message: errorMessage(error) });
    } finally {
      setImporting(false);
    }
  }

  const connected = backendConfigured();
  const toneClass =
    status.tone === "ok"
      ? "border-success bg-success-soft text-success"
      : status.tone === "error"
        ? "border-destructive bg-destructive-soft text-destructive"
        : "border-border bg-muted text-foreground";

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 font-display">
            <Database className="h-5 w-5 text-primary" /> Shared database (PHP + MySQL)
          </CardTitle>
          <CardDescription>
            Register a child on one device and check them in on another. The browser calls a PHP API
            on your XAMPP machine directly over HTTPS — this app never connects to MySQL itself.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-1.5">
            <Label htmlFor="backend-url">Backend URL</Label>
            <Input
              id="backend-url"
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              placeholder="https://your-host/nursery-guard-api"
              className="font-mono"
            />
            <p className="text-sm text-muted-foreground">
              The folder that contains <span className="font-mono">api/</span> — no trailing slash.
            </p>
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="device-token">This device's token</Label>
            <Input
              id="device-token"
              value={deviceToken}
              onChange={(event) => setDeviceToken(event.target.value)}
              placeholder="Paste the token the Head Admin created for this device"
              className="font-mono"
            />
            <p className="text-sm text-muted-foreground">
              Required for registration, check-in and check-out on this device.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button onClick={saveConnection} className="gap-2">
              <CheckCircle2 className="h-4 w-4" /> Save on this device
            </Button>
            <Button onClick={testConnection} variant="outline" className="gap-2">
              <PlugZap className="h-4 w-4" /> Test connection
            </Button>
          </div>

          <p className={`rounded-xl border px-3 py-2.5 text-sm font-semibold ${toneClass}`}>
            {status.tone === "busy" && <Loader2 className="mr-2 inline h-4 w-4 animate-spin" />}
            {status.message ||
              (connected
                ? "This device is configured for the shared database."
                : "Not configured — the app is using local demo data.")}
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 font-display">
            <ShieldCheck className="h-5 w-5 text-primary" /> Database admin
          </CardTitle>
          <CardDescription>
            Sign in to the PHP API to authorize devices and import students. Use “Create the first
            admin” only once, while the database has no admin.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {signedInAs ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-success bg-success-soft px-3 py-2.5">
              <span className="text-sm font-bold text-success">Signed in as {signedInAs}</span>
              <Button onClick={handleSignOut} variant="outline" size="sm">
                Sign out
              </Button>
            </div>
          ) : (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="grid gap-1.5">
                  <Label htmlFor="api-email">Admin email</Label>
                  <Input
                    id="api-email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder="you@school.edu"
                    autoComplete="username"
                  />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="api-password">Admin password</Label>
                  <Input
                    id="api-password"
                    type="password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder="At least 8 characters"
                    autoComplete="current-password"
                  />
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => handleAdminAuth("login")} className="gap-2">
                  <ShieldCheck className="h-4 w-4" /> Sign in
                </Button>
                <Button
                  onClick={() => handleAdminAuth("setup")}
                  variant="outline"
                  className="gap-2"
                >
                  Create the first admin
                </Button>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {signedInAs && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 font-display">
              <Tablet className="h-5 w-5 text-primary" /> Authorized devices
            </CardTitle>
            <CardDescription>
              Each kiosk or registration device needs its own token. Revoke a lost tablet here.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-[1fr_auto_auto] sm:items-end">
              <div className="grid gap-1.5">
                <Label htmlFor="device-name">New device name</Label>
                <Input
                  id="device-name"
                  value={deviceName}
                  onChange={(event) => setDeviceName(event.target.value)}
                  placeholder="Door tablet"
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="device-kind">Kind</Label>
                <select
                  id="device-kind"
                  value={deviceKind}
                  onChange={(event) =>
                    setDeviceKind(event.target.value === "registration" ? "registration" : "kiosk")
                  }
                  className="h-9 w-full rounded-md border border-input bg-input px-3 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="kiosk">Kiosk</option>
                  <option value="registration">Registration</option>
                </select>
              </div>
              <Button onClick={handleCreateDevice} className="gap-2">
                <Tablet className="h-4 w-4" /> Authorize
              </Button>
            </div>

            {newToken && (
              <div className="rounded-xl border border-warning bg-warning-soft p-3">
                <p className="text-sm font-bold text-warning-strong">
                  Copy this token now — it is shown only once.
                </p>
                <p className="mt-1 break-all font-mono text-sm text-foreground">{newToken}</p>
              </div>
            )}

            {devices.length === 0 ? (
              <p className="text-sm text-muted-foreground">No devices authorized yet.</p>
            ) : (
              <ul className="divide-y divide-border rounded-xl border border-border">
                {devices.map((device) => (
                  <li
                    key={device.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold">{device.name}</p>
                      <p className="text-sm text-muted-foreground">
                        {device.kind === "kiosk" ? "Kiosk" : "Registration"} ·{" "}
                        {device.revoked
                          ? "Revoked"
                          : device.lastSeenAt
                            ? `Last seen ${new Date(device.lastSeenAt).toLocaleString()}`
                            : "Never used"}
                      </p>
                    </div>
                    {device.revoked ? (
                      <span className="text-sm font-bold text-muted-foreground">Revoked</span>
                    ) : (
                      <Button
                        onClick={() => handleRevoke(device.id)}
                        variant="outline"
                        size="sm"
                        className="gap-1.5"
                      >
                        <Trash2 className="h-4 w-4" /> Revoke
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      )}

      {signedInAs && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 font-display">
              <Upload className="h-5 w-5 text-primary" /> Import students from this browser
            </CardTitle>
            <CardDescription>
              Run this on the browser where the students were originally registered. Repeat imports
              are safe: nothing is duplicated.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Button onClick={handleImport} disabled={importing} className="gap-2">
              {importing ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Upload className="h-4 w-4" />
              )}
              {importing ? "Importing…" : "Import students from this browser"}
            </Button>

            {importResult && (
              <div className="space-y-3">
                <div className="grid gap-2 sm:grid-cols-3">
                  <div className="rounded-xl border border-success bg-success-soft p-3">
                    <p className="text-sm font-bold text-success">Imported</p>
                    <p className="text-2xl font-bold">{importResult.imported}</p>
                  </div>
                  <div className="rounded-xl border border-border bg-muted p-3">
                    <p className="text-sm font-bold text-muted-foreground">Skipped</p>
                    <p className="text-2xl font-bold">{importResult.skipped}</p>
                  </div>
                  <div className="rounded-xl border border-warning bg-warning-soft p-3">
                    <p className="text-sm font-bold text-warning-strong">Flagged</p>
                    <p className="text-2xl font-bold">{importResult.flagged}</p>
                  </div>
                </div>

                {importResult.conflicts.length > 0 && (
                  <div className="rounded-xl border border-warning bg-warning-soft p-3">
                    <p className="flex items-center gap-2 text-sm font-bold text-warning-strong">
                      <AlertTriangle className="h-4 w-4" /> Needs review
                    </p>
                    <ul className="mt-2 space-y-1.5">
                      {importResult.conflicts.map((conflict, index) => (
                        <li key={`${conflict.studentId}-${index}`} className="text-sm">
                          <span className="font-mono font-bold">{conflict.studentId}</span> —{" "}
                          {conflict.details}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

/** Small badge used elsewhere to show whether the shared database is on. */
export function BackendStatusBadge() {
  const configured = backendConfigured();
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-sm font-bold ${
        configured
          ? "border-success bg-success-soft text-success"
          : "border-border bg-muted text-muted-foreground"
      }`}
    >
      <Database className="h-3.5 w-3.5" />
      {configured ? "Shared database" : "Local demo data"}
    </span>
  );
}

export { backendUrl };
