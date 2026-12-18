import { useState } from "react";
import { useApp } from "@/components/app-context";
import { AuthForm } from "@/components/auth-form";
import { BackendPanel } from "@/components/backend-panel";
import { loadAdmin, saveAdmin } from "@/lib/db";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Settings as SettingsIcon, CheckCircle2 } from "lucide-react";

export function SettingsPage() {
  const { session, hydrated, refreshAdmin } = useApp();

  if (!hydrated) return <div className="h-24 animate-pulse rounded-2xl bg-muted" />;
  if (session?.role !== "admin" || session.teacherRole !== "head") {
    return <AuthForm mode="login" role="admin" onDone={() => {}} />;
  }

  const admin = loadAdmin();
  if (!admin) return null;

  const [cutoff, setCutoff] = useState(admin.checkInCutoff || "09:00");
  const [retention, setRetention] = useState(String(admin.photoRetentionDays ?? 30));
  const [kioskPin, setKioskPin] = useState(admin.kioskPin || "1234");
  const [inviteCode, setInviteCode] = useState(admin.inviteCode || "SPROUTS-2026");
  const [saved, setSaved] = useState(false);

  function save() {
    saveAdmin({
      ...admin!,
      checkInCutoff: cutoff,
      photoRetentionDays: Number(retention) || 30,
      kioskPin: kioskPin,
      inviteCode: inviteCode.trim() || "SPROUTS-2026",
    });
    refreshAdmin();
    setSaved(true);
    window.setTimeout(() => setSaved(false), 2000);
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="flex items-center gap-2 font-display text-2xl font-bold">
          <SettingsIcon className="h-6 w-6 text-primary" /> Settings
        </h1>
        <p className="text-sm text-muted-foreground">School-wide settings (Head Admin only).</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="font-display">Attendance</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-1.5">
            <Label>Check-in cutoff time</Label>
            <Input type="time" value={cutoff} onChange={(e) => setCutoff(e.target.value)} />
            <p className="text-xs text-muted-foreground">
              Check-ins after this time are marked "Late".
            </p>
          </div>
          <div className="grid gap-1.5">
            <Label>Photo retention (days)</Label>
            <Input
              type="number"
              value={retention}
              onChange={(e) => setRetention(e.target.value)}
              min={1}
            />
            <p className="text-xs text-muted-foreground">
              Check-in/out snapshot photos are auto-deleted after this many days. The attendance
              record stays.
            </p>
          </div>
          <div className="grid gap-1.5">
            <Label>Kiosk exit PIN</Label>
            <Input
              type="password"
              inputMode="numeric"
              value={kioskPin}
              onChange={(e) => setKioskPin(e.target.value)}
              maxLength={8}
            />
            <p className="text-xs text-muted-foreground">
              A teacher enters this PIN to exit kiosk mode.
            </p>
          </div>
          <div className="grid gap-1.5">
            <Label>School invite code</Label>
            <Input
              value={inviteCode}
              onChange={(e) => setInviteCode(e.target.value)}
              placeholder="SPROUTS-2026"
              className="font-mono"
            />
            <p className="text-xs text-muted-foreground">
              New teachers enter this code to create their own account from the Teacher sign-in
              page.
            </p>
          </div>
          <Button onClick={save} className="gap-2">
            <CheckCircle2 className="h-4 w-4" /> {saved ? "Saved!" : "Save settings"}
          </Button>
        </CardContent>
      </Card>

      <BackendPanel />
    </div>
  );
}
