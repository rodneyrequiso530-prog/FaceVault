import { PartyPopper, ScanFace } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";

/** Success screen — only shown once the save (local or database) has returned. */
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
        <p className="text-muted-foreground">
          Welcome, {name}! Student ID{" "}
          <span className="font-mono font-bold text-foreground">{id}</span> has been created.{" "}
          {savedToDatabase
            ? "Their details and face data are saved in the school database, so they can check in on any authorized device."
            : "Their photos and face data are now saved, and the guardian can sign in to view their profile."}
        </p>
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

export function Field({
  label,
  required,
  children,
}: {
  label: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="grid gap-1.5">
      <Label>
        {label}
        {required && <span className="text-destructive"> *</span>}
      </Label>
      {children}
    </div>
  );
}
