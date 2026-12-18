import { useMemo } from "react";
import { getClass } from "@/lib/classes";
import { loadAttendance } from "@/lib/db";
import type { AttendanceRecord, CapacityAlert, Student } from "@/lib/types";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { DoorOpen, Volume2 } from "lucide-react";

/** Red banner when a room is over capacity (with sound), yellow when exactly full. */
export function CapacityBanner({
  overAlerts,
  fullAlerts,
}: {
  overAlerts: CapacityAlert[];
  fullAlerts: CapacityAlert[];
}) {
  if (overAlerts.length === 0 && fullAlerts.length === 0) return null;

  if (overAlerts.length > 0) {
    return (
      <div className="flex items-center gap-3 rounded-2xl border border-destructive/50 bg-destructive/10 px-4 py-3 text-destructive">
        <Volume2 className="h-5 w-5 shrink-0 blink" />
        <div className="text-sm font-bold">
          {overAlerts.map((a, i) => (
            <span key={a.id}>
              {i > 0 && " · "}
              {a.roomName} is over capacity: {a.count}/{capOf(a)} — see {a.studentName}
            </span>
          ))}
        </div>
      </div>
    );
  }
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-warning bg-warning-soft px-4 py-3 text-warning-strong">
      <DoorOpen className="h-5 w-5 shrink-0" />
      <div className="text-sm font-bold">
        {fullAlerts.map((a, i) => (
          <span key={a.id}>
            {i > 0 && " · "}
            {a.roomName} is full ({a.count}/{capOf(a)})
          </span>
        ))}
      </div>
    </div>
  );
}

function capOf(a: CapacityAlert): number {
  if (a.classId) {
    const c = getClass(a.classId);
    if (c) return c.maxCapacity;
  }
  return a.count ?? 0;
}

/** Log of capacity / wrong-room events with an active-alert count badge. */
export function CapacityAlerts({
  alerts,
  onRecompute,
}: {
  alerts: CapacityAlert[];
  onRecompute: () => void;
}) {
  const active = alerts.filter((a) => !a.resolved);
  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle className="flex items-center gap-2 font-display">
            <DoorOpen className="h-5 w-5 text-warning" /> Capacity Alerts
            {active.length > 0 && (
              <Badge className="bg-warning-soft text-warning-strong">{active.length}</Badge>
            )}
          </CardTitle>
          <p className="text-sm text-muted-foreground">
            Over-capacity, full-room and wrong-room events. Banners clear as rooms return to limit.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={onRecompute}>
          Recompute
        </Button>
      </CardHeader>
      <CardContent>
        {alerts.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
            No capacity alerts recorded.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>When</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Room</TableHead>
                  <TableHead>Count</TableHead>
                  <TableHead>Child</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {alerts.slice(0, 60).map((a) => (
                  <TableRow key={a.id}>
                    <TableCell className="text-sm text-muted-foreground">
                      {new Date(a.timestamp).toLocaleString([], {
                        month: "short",
                        day: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </TableCell>
                    <TableCell>
                      {a.kind === "over" ? (
                        <Badge className="bg-destructive/10 text-destructive">Over capacity</Badge>
                      ) : a.kind === "full" ? (
                        <Badge className="bg-warning-soft text-warning-strong">Room full</Badge>
                      ) : a.kind === "wrongRoom" ? (
                        <Badge className="bg-destructive/10 text-destructive">Wrong room</Badge>
                      ) : (
                        <Badge variant="secondary">Override</Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-sm">{a.roomName}</TableCell>
                    <TableCell className="text-sm">{a.count ?? "—"}</TableCell>
                    <TableCell className="text-sm font-bold">{a.studentName}</TableCell>
                    <TableCell>
                      {a.resolved ? (
                        <Badge variant="secondary">Cleared</Badge>
                      ) : (
                        <Badge className="bg-warning-soft text-warning-strong">Active</Badge>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function usePhotoHistory(studentId: string): AttendanceRecord[] {
  return useMemo(
    () =>
      loadAttendance()
        .filter((a) => a.studentId === studentId)
        .sort((a, b) => b.timestamp.localeCompare(a.timestamp)),
    [studentId],
  );
}

export type { Student };
