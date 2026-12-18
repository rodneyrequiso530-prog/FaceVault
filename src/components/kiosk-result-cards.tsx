import type { PickupPerson } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { CheckCircle2, Clock, ShieldAlert, AlertTriangle, UserX } from "lucide-react";
import { fmtTime, type ScanResult } from "@/components/kiosk-scan-types";

/*
 * The big result cards shown on the kiosk screen after each scan. Kept in their
 * own module so the scanner component stays focused on the camera loop.
 */

export function KioskResultCards({
  result,
  mode,
  onConfirmPickup,
  onBlockPickup,
}: {
  result: ScanResult;
  mode: "checkin" | "checkout";
  onConfirmPickup: (person: PickupPerson | null) => void;
  onBlockPickup: () => void;
}) {
  return (
    <div className="space-y-4">
      {!result && (
        <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-border bg-card p-6 text-center">
          <p className="font-display text-2xl font-bold">
            {mode === "checkin" ? "Scanning for check-in…" : "Scanning for check-out…"}
          </p>
          <p className="max-w-md text-xl text-muted-foreground">
            Hold the child's face in frame. The kiosk checks them{" "}
            {mode === "checkin" ? "in" : "out"} automatically and returns to scanning.
          </p>
        </div>
      )}

      {result?.kind === "checkedIn" && (
        <Card className="pop-in border-success bg-success-soft">
          <CardContent className="space-y-4 p-6">
            <div className="flex items-center gap-2 text-xl font-bold text-success">
              <CheckCircle2 className="h-6 w-6" /> Checked in
            </div>
            <div className="flex items-center gap-4">
              <img
                src={result.photo}
                alt={`Check-in photo of ${result.student.fullName}`}
                className="h-24 w-24 rounded-2xl border border-border object-cover"
              />
              <div>
                <h2 className="font-display text-3xl font-bold">{result.student.fullName}</h2>
                <p className="text-lg text-muted-foreground">{result.student.classSection}</p>
                <p className="font-mono text-base text-muted-foreground">ID {result.student.id}</p>
              </div>
            </div>
            <div className="rounded-lg bg-card p-3 text-base">
              <span className="flex items-center gap-1.5 text-sm font-bold uppercase text-muted-foreground">
                <Clock className="h-4 w-4" /> Check-in time
              </span>
              <span className="mt-1 block text-xl font-bold">{fmtTime(result.at)}</span>
            </div>
            {result.outcome?.wrongRoom && (
              <div className="flex items-start gap-2 rounded-lg border border-destructive bg-destructive-soft px-3 py-2.5 text-lg font-bold text-destructive">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
                <span>
                  {result.student.fullName} belongs to {result.outcome.className}, not this room (
                  {result.outcome.roomName}).
                </span>
              </div>
            )}
            {result.outcome?.over && (
              <div className="flex items-start gap-2 rounded-lg border border-destructive bg-destructive-soft px-3 py-2.5 text-xl font-bold text-destructive">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
                <span>
                  {result.outcome.roomName} is over capacity: {result.outcome.count}/
                  {result.outcome.capacity}. A teacher has been alerted.
                </span>
              </div>
            )}
            {result.outcome?.full && !result.outcome.over && (
              <div className="flex items-start gap-2 rounded-lg border border-warning bg-warning-soft px-3 py-2.5 text-xl font-bold text-warning-strong">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
                <span>
                  {result.outcome.roomName} is full: {result.outcome.count}/
                  {result.outcome.capacity}.
                </span>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {result?.kind === "alreadyIn" && (
        <Card className="pop-in border-muted bg-card">
          <CardContent className="flex flex-col items-center gap-2 p-6 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
              <UserX className="h-6 w-6" />
            </span>
            <h2 className="font-display text-2xl font-bold">
              {result.student.fullName} already checked in at {fmtTime(result.at)}
            </h2>
            <p className="text-xl text-muted-foreground">No new check-in was recorded.</p>
          </CardContent>
        </Card>
      )}

      {result?.kind === "verifyPickup" && (
        <Card className="pop-in border-primary bg-card">
          <CardContent className="space-y-4 p-6">
            <div className="flex items-center gap-4">
              <img
                src={result.photo}
                alt={`Check-out photo of ${result.student.fullName}`}
                className="h-24 w-24 rounded-2xl border border-border object-cover"
              />
              <div>
                <h2 className="font-display text-3xl font-bold">{result.student.fullName}</h2>
                <p className="text-lg text-muted-foreground">{result.student.classSection}</p>
                <p className="font-mono text-base text-muted-foreground">ID {result.student.id}</p>
              </div>
            </div>
            <div>
              <p className="mb-2 text-xl font-bold">Who is picking up? Tap to confirm.</p>
              {result.student.pickupPeople.length === 0 ? (
                <p className="rounded-lg bg-muted p-3 text-lg text-muted-foreground">
                  No authorized pickup people on file. Verify the adult's ID before confirming.
                </p>
              ) : (
                <div className="grid gap-2 sm:grid-cols-2">
                  {result.student.pickupPeople.map((p) => (
                    <button
                      key={p.id}
                      onClick={() => onConfirmPickup(p)}
                      className="flex items-center gap-3 rounded-xl border border-border bg-card p-3 text-left transition-colors hover:bg-accent-soft"
                    >
                      <img
                        src={p.photo || result.student.profilePhoto}
                        alt={p.name}
                        className="h-12 w-12 rounded-full border border-border object-cover"
                      />
                      <div className="min-w-0">
                        <div className="truncate text-lg font-bold">{p.name}</div>
                        <div className="truncate text-base text-muted-foreground">
                          {p.relationship} · {p.phone || "no phone"}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => onConfirmPickup(null)} variant="outline" className="gap-2">
                <CheckCircle2 className="h-4 w-4" /> Confirm other verified adult
              </Button>
              <Button onClick={onBlockPickup} variant="destructive" className="gap-2">
                <ShieldAlert className="h-4 w-4" /> Not on pickup list
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {result?.kind === "checkedOut" && (
        <Card className="pop-in border-success bg-success-soft">
          <CardContent className="space-y-4 p-6">
            <div className="flex items-center gap-2 text-xl font-bold text-success">
              <CheckCircle2 className="h-6 w-6" /> Checked out
            </div>
            <div className="flex items-center gap-4">
              <img
                src={result.photo}
                alt={`Check-out photo of ${result.student.fullName}`}
                className="h-24 w-24 rounded-2xl border border-border object-cover"
              />
              <div>
                <h2 className="font-display text-3xl font-bold">{result.student.fullName}</h2>
                <p className="text-lg text-muted-foreground">{result.student.classSection}</p>
                <p className="font-mono text-base text-muted-foreground">ID {result.student.id}</p>
              </div>
            </div>
            <dl className="grid grid-cols-2 gap-3 text-base">
              <div className="rounded-lg bg-card p-3">
                <dt className="flex items-center gap-1.5 text-sm font-bold uppercase text-muted-foreground">
                  <Clock className="h-4 w-4" /> Check-out time
                </dt>
                <dd className="mt-1 text-xl font-bold">{fmtTime(result.at)}</dd>
              </div>
              <div className="rounded-lg bg-card p-3">
                <dt className="text-sm font-bold uppercase text-muted-foreground">Picked up by</dt>
                <dd className="mt-1 text-xl font-bold">{result.pickedUpBy ?? "Verified adult"}</dd>
              </div>
            </dl>
          </CardContent>
        </Card>
      )}

      {result?.kind === "blocked" && (
        <Card className="pop-in border-destructive bg-destructive-soft">
          <CardContent className="flex flex-col items-center gap-2 p-6 text-center">
            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-card text-destructive">
              <ShieldAlert className="h-7 w-7" />
            </span>
            <h2 className="font-display text-2xl font-bold">Check-out blocked</h2>
            <p className="max-w-md text-xl text-foreground">
              The check-out was undone. {result.student.fullName}'s guardians and the teacher have
              been alerted.
            </p>
          </CardContent>
        </Card>
      )}

      {result?.kind === "notCheckedIn" && (
        <Card className="pop-in border-warning bg-warning-soft">
          <CardContent className="flex flex-col items-center gap-2 p-6 text-center">
            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-card text-warning-strong">
              <AlertTriangle className="h-7 w-7" />
            </span>
            <h2 className="font-display text-2xl font-bold">
              {result.student.fullName} is not checked in yet
            </h2>
            <p className="max-w-md text-xl text-foreground">
              A child must be checked in before they can be checked out.
            </p>
          </CardContent>
        </Card>
      )}

      {result?.kind === "alreadyOut" && (
        <Card className="pop-in border-muted bg-card">
          <CardContent className="flex flex-col items-center gap-2 p-6 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
              <UserX className="h-6 w-6" />
            </span>
            <h2 className="font-display text-2xl font-bold">
              {result.student.fullName} already checked out
            </h2>
            <p className="text-xl text-muted-foreground">No need to check out again.</p>
          </CardContent>
        </Card>
      )}

      {result?.kind === "unknown" && (
        <Card className="pop-in border-destructive bg-destructive-soft">
          <CardContent className="flex flex-col items-center gap-2 p-6 text-center">
            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-card text-destructive">
              <ShieldAlert className="h-7 w-7" />
            </span>
            <h2 className="font-display text-2xl font-bold">Face not recognized</h2>
            <p className="text-xl text-foreground">Please see the teacher.</p>
          </CardContent>
        </Card>
      )}

      {result?.kind === "unavailable" && (
        <Card className="pop-in border-warning bg-warning-soft">
          <CardContent className="flex flex-col items-center gap-2 p-6 text-center">
            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-card text-warning-strong">
              <AlertTriangle className="h-7 w-7" />
            </span>
            <h2 className="font-display text-2xl font-bold">Unable to check registration</h2>
            <p className="text-xl text-foreground">Please ask a staff member.</p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
