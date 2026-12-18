import { PartyPopper, ScanFace, Database, HardDrive } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export function RegistrationSuccess({
  id,
  name,
  savedToDatabase,
  onCheckIn,
  onPortal,
}: {
  id: string;
  name: string;
  savedToDatabase: boolean;
  onCheckIn: () => void;
  onPortal: () => void;
}) {
  return (
    <Card className="mx-auto max-w-xl pop-in">
      <CardContent className="flex flex-col items-center gap-4 p-8 text-center">
        <span className="flex h-16 w-16 items-center justify-center rounded-full bg-success/15 text-success">
          <PartyPopper className="h-8 w-8" />
        </span>
        <h2 className="font-display text-2xl font-bold">Registration complete</h2>
        <p className="text-base text-foreground">
          Welcome, {name}! Student ID{" "}
          <span className="font-mono font-bold text-foreground">{id}</span> has been created.
        </p>

        {savedToDatabase ? (
          <p className="flex items-start gap-2 rounded-xl border border-success bg-success-soft p-3 text-left text-base font-medium text-foreground">
            <Database className="mt-0.5 h-5 w-5 shrink-0 text-success" />
            Saved to the school database. This child can now check in on any authorized device.
          </p>
        ) : (
          <p className="flex items-start gap-2 rounded-xl border border-warning bg-warning-soft p-3 text-left text-base font-medium text-foreground">
            <HardDrive className="mt-0.5 h-5 w-5 shrink-0 text-warning-strong" />
            Saved in this browser only (demo mode). Connect the school backend in Settings so this
            child can check in on another device.
          </p>
        )}

        <div className="flex flex-wrap justify-center gap-3 pt-2">
          <Button onClick={onCheckIn} className="gap-2">
            <ScanFace className="h-4 w-4" /> Do a check-in
          </Button>
          <Button variant="outline" onClick={onPortal} className="gap-2">
            Teacher portal
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
