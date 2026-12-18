import { useEffect, useRef, useState } from "react";
import {
  loadSecurityAlerts,
  setSecurityAlertStatus,
  deleteSecurityAlert,
  clearSecurityAlerts,
  addKnownPerson,
  extractDescriptorFromPhoto,
} from "@/lib/security-alerts";
import type { SecurityAlert } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ShieldAlert, Check, Trash2, EyeOff, UserPlus, Bell, Volume2 } from "lucide-react";

function beep(): void {
  if (typeof window === "undefined") return;
  try {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = 660;
    osc.type = "sine";
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.2, ctx.currentTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.4);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.42);
    setTimeout(() => void ctx.close(), 600);
  } catch {
    /* audio unavailable */
  }
}

export function SecurityAlertsPanel() {
  const [alerts, setAlerts] = useState<SecurityAlert[]>([]);
  const [banner, setBanner] = useState(false);
  const prevNewRef = useRef(0);

  const [adding, setAdding] = useState<SecurityAlert | null>(null);
  const [name, setName] = useState("");
  const [role, setRole] = useState<"staff" | "pickup">("staff");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    const load = () => {
      const list = loadSecurityAlerts();
      setAlerts(list);
      const newCount = list.filter((a) => a.status === "new").length;
      if (newCount > prevNewRef.current) {
        beep();
        setBanner(true);
      }
      prevNewRef.current = newCount;
    };
    load();
    const id = window.setInterval(load, 2000);
    const onEvent = () => load();
    window.addEventListener("nurseryguard:security-alert", onEvent);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("nurseryguard:security-alert", onEvent);
    };
  }, []);

  const newCount = alerts.filter((a) => a.status === "new").length;

  function refresh() {
    setAlerts(loadSecurityAlerts());
  }

  async function handleAddKnown() {
    if (!adding) return;
    setBusy(true);
    setErr(null);
    try {
      const descriptor = await extractDescriptorFromPhoto(adding.photo);
      if (!descriptor) {
        setErr("Couldn't detect a face in this snapshot. Try a clearer one.");
        setBusy(false);
        return;
      }
      addKnownPerson({
        id: crypto.randomUUID(),
        name: name.trim() || "Known person",
        role,
        descriptor,
        photo: adding.photo,
        createdAt: new Date().toISOString(),
      });
      setSecurityAlertStatus(adding.id, "reviewed");
      setAdding(null);
      setName("");
      setRole("staff");
      refresh();
    } catch {
      setErr("Failed to process the snapshot.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="border-destructive/30">
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2">
          <CardTitle className="flex items-center gap-2 font-display">
            <ShieldAlert className="h-5 w-5 text-destructive" /> Security alerts
          </CardTitle>
          {newCount > 0 && (
            <Badge className="gap-1 bg-destructive text-destructive-foreground">
              <Bell className="h-3 w-3" /> {newCount} new
            </Badge>
          )}
        </div>
        {alerts.length > 0 && (
          <Button
            variant="outline"
            size="sm"
            className="gap-2"
            onClick={() => {
              clearSecurityAlerts();
              refresh();
            }}
          >
            <Trash2 className="h-4 w-4" /> Delete all alerts
          </Button>
        )}
      </CardHeader>
      <CardContent className="space-y-4">
        {banner && newCount > 0 && (
          <div className="flex items-center justify-between gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2.5 text-sm font-bold text-destructive">
            <span className="flex items-center gap-2">
              <Volume2 className="h-4 w-4" /> New unrecognized person alert — review the snapshot
              below.
            </span>
            <Button variant="ghost" size="sm" onClick={() => setBanner(false)}>
              Dismiss
            </Button>
          </div>
        )}

        {alerts.length === 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-border p-8 text-center">
            <ShieldAlert className="h-6 w-6 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">No unrecognized-person snapshots yet.</p>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {alerts.map((a) => (
              <div key={a.id} className="flex gap-3 rounded-xl border border-border bg-card p-3">
                <img
                  src={a.photo}
                  alt="Unrecognized person snapshot"
                  className="h-24 w-24 rounded-lg border border-border object-cover"
                />
                <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-semibold text-muted-foreground">
                      {a.source}
                    </span>
                    {a.status === "new" ? (
                      <Badge className="bg-destructive text-destructive-foreground">New</Badge>
                    ) : a.status === "reviewed" ? (
                      <Badge className="gap-1 bg-success/15 text-success">
                        <Check className="h-3 w-3" /> Reviewed
                      </Badge>
                    ) : (
                      <Badge variant="secondary">Dismissed</Badge>
                    )}
                  </div>
                  <span className="text-xs text-muted-foreground">
                    {new Date(a.timestamp).toLocaleString([], {
                      month: "short",
                      day: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                  <div className="mt-auto flex flex-wrap gap-1.5">
                    <Button
                      size="sm"
                      variant="outline"
                      className="gap-1.5"
                      onClick={() => {
                        setSecurityAlertStatus(a.id, "reviewed");
                        refresh();
                      }}
                    >
                      <Check className="h-3.5 w-3.5" /> Reviewed
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="gap-1.5"
                      onClick={() => {
                        setSecurityAlertStatus(a.id, "dismissed");
                        refresh();
                      }}
                    >
                      <EyeOff className="h-3.5 w-3.5" /> Dismiss
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="gap-1.5"
                      onClick={() => {
                        setAdding(a);
                        setName("");
                        setErr(null);
                      }}
                    >
                      <UserPlus className="h-3.5 w-3.5" /> Add as known
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="gap-1.5 text-muted-foreground hover:text-destructive"
                      onClick={() => {
                        deleteSecurityAlert(a.id);
                        refresh();
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Delete
                    </Button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>

      <Dialog open={!!adding} onOpenChange={(o) => !o && setAdding(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 font-display">
              <UserPlus className="h-5 w-5 text-primary" /> Add as known person
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Register this face as staff or a pickup person so it won't alert again.
            </p>
            {adding && (
              <img
                src={adding.photo}
                alt="Snapshot"
                className="h-32 w-32 rounded-lg border border-border object-cover"
              />
            )}
            <Input
              placeholder="Name (e.g. Mr. Lee, Aunt Rita)"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <div className="flex gap-2">
              <button
                className={`flex-1 rounded-lg border px-3 py-2 text-sm font-semibold ${
                  role === "staff"
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-border bg-card text-foreground"
                }`}
                onClick={() => setRole("staff")}
              >
                Staff
              </button>
              <button
                className={`flex-1 rounded-lg border px-3 py-2 text-sm font-semibold ${
                  role === "pickup"
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-border bg-card text-foreground"
                }`}
                onClick={() => setRole("pickup")}
              >
                Pickup person
              </button>
            </div>
            {err && <p className="text-sm text-destructive">{err}</p>}
            <div className="flex gap-2">
              <Button variant="outline" className="flex-1" onClick={() => setAdding(null)}>
                Cancel
              </Button>
              <Button className="flex-1 gap-2" disabled={busy} onClick={handleAddKnown}>
                {busy ? "Saving…" : "Save"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
