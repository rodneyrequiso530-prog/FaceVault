import { useMemo } from "react";
import { loadAlerts, loadAttendance } from "@/lib/db";
import type { AttendanceRecord, Student } from "@/lib/types";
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
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  Users,
  Trash2,
  ShieldAlert,
  Fingerprint,
  UserRound,
  Camera,
  MailCheck,
  MailX,
  Clock,
} from "lucide-react";

export function StatCard({
  icon: Icon,
  label,
  value,
  tone,
}: {
  icon: typeof Users;
  label: string;
  value: number;
  tone: "primary" | "success" | "muted";
}) {
  const colors: Record<typeof tone, string> = {
    primary: "bg-primary/10 text-primary",
    success: "bg-success/15 text-success",
    muted: "bg-muted text-muted-foreground",
  };
  return (
    <Card>
      <CardContent className="flex items-center gap-4 p-5">
        <span className={`flex h-12 w-12 items-center justify-center rounded-2xl ${colors[tone]}`}>
          <Icon className="h-6 w-6" />
        </span>
        <div>
          <div className="font-display text-3xl font-bold leading-none">{value}</div>
          <div className="mt-1 text-sm text-muted-foreground">{label}</div>
        </div>
      </CardContent>
    </Card>
  );
}

export function TodaysCheckIns({
  records,
  students,
  onSelect,
}: {
  records: AttendanceRecord[];
  students: Student[];
  onSelect: (s: Student) => void;
}) {
  const byId = new Map(students.map((s) => [s.id, s]));
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 font-display">
          <Camera className="h-5 w-5 text-primary" /> Today's Check-Ins
          {records.length > 0 && (
            <Badge className="bg-primary/15 text-primary">{records.length}</Badge>
          )}
        </CardTitle>
        <p className="text-sm text-muted-foreground">
          Newest first. Click a student to see their full check-in photo history.
        </p>
      </CardHeader>
      <CardContent>
        {records.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
            No students have checked in today yet.
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {records.map((rec) => {
              const student = byId.get(rec.studentId);
              if (!student) return null;
              return (
                <button
                  key={rec.id}
                  onClick={() => onSelect(student)}
                  className="flex items-center gap-3 rounded-2xl border border-border bg-card p-3 text-left shadow-sm transition-colors hover:bg-accent/30"
                >
                  <img
                    src={rec.photo}
                    alt={`Check-in photo of ${student.fullName}`}
                    className="h-14 w-14 rounded-xl border border-border object-cover"
                  />
                  <div className="min-w-0">
                    <div className="truncate font-bold">{student.fullName}</div>
                    <div className="truncate text-sm text-muted-foreground">
                      {student.classSection}
                    </div>
                    <div className="mt-0.5 flex items-center gap-1.5 text-xs font-semibold text-primary">
                      <Clock className="h-3 w-3" />
                      {new Date(rec.timestamp).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function PhotoHistoryDialog({
  student,
  onClose,
}: {
  student: Student;
  onClose: () => void;
}) {
  const history = useMemo(
    () =>
      loadAttendance()
        .filter((a) => a.studentId === student.id)
        .sort((a, b) => b.timestamp.localeCompare(a.timestamp)),
    [student.id],
  );
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="font-display">
            Check-in photo history · {student.fullName}
          </DialogTitle>
          <DialogDescription>
            {student.classSection} · ID {student.id} · {history.length} check-in
            {history.length === 1 ? "" : "s"} recorded.
          </DialogDescription>
        </DialogHeader>
        {history.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
            No check-ins recorded for this student.
          </div>
        ) : (
          <div className="max-h-[60vh] overflow-y-auto pr-1">
            <div className="grid gap-3 sm:grid-cols-2">
              {history.map((rec) => (
                <div
                  key={rec.id}
                  className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm"
                >
                  <img
                    src={rec.photo}
                    alt={`Check-in photo of ${student.fullName} on ${rec.timestamp}`}
                    className="aspect-[4/3] w-full object-cover"
                  />
                  <div className="flex items-center justify-between gap-2 p-3 text-sm">
                    <div>
                      <div className="font-bold">
                        {new Date(rec.timestamp).toLocaleDateString(undefined, {
                          weekday: "short",
                          month: "short",
                          day: "numeric",
                        })}
                      </div>
                      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <Clock className="h-3 w-3" />
                        {new Date(rec.timestamp).toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </div>
                    </div>
                    {rec.notificationStatus === "sent" ? (
                      <Badge className="gap-1 bg-success/15 text-success">
                        <MailCheck className="h-3 w-3" /> Sent
                      </Badge>
                    ) : (
                      <Badge variant="secondary" className="gap-1 text-muted-foreground">
                        <MailX className="h-3 w-3" /> Failed
                      </Badge>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function DuplicateAlerts({
  alerts,
  students,
  onClear,
}: {
  alerts: ReturnType<typeof loadAlerts>;
  students: Student[];
  onClear: () => void;
}) {
  const byId = new Map(students.map((s) => [s.id, s]));
  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle className="flex items-center gap-2 font-display">
            <ShieldAlert className="h-5 w-5 text-destructive" /> Duplicate Alerts
            {alerts.length > 0 && (
              <Badge className="bg-destructive/15 text-destructive">{alerts.length}</Badge>
            )}
          </CardTitle>
          <p className="text-sm text-muted-foreground">
            Blocked duplicate registration and re-capture attempts.
          </p>
        </div>
        {alerts.length > 0 && (
          <Button variant="outline" size="sm" onClick={onClear} className="gap-2">
            <Trash2 className="h-4 w-4" /> Clear
          </Button>
        )}
      </CardHeader>
      <CardContent>
        {alerts.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
            No duplicate attempts recorded.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>When</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Name entered</TableHead>
                  <TableHead>Matched student</TableHead>
                  <TableHead>Outcome</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {alerts.map((a) => {
                  const matched = a.matchedStudentId ? byId.get(a.matchedStudentId) : undefined;
                  return (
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
                        {a.kind === "face" ? (
                          <Badge className="gap-1 bg-destructive/10 text-destructive">
                            <Fingerprint className="h-3 w-3" /> Face
                          </Badge>
                        ) : (
                          <Badge variant="secondary" className="gap-1">
                            <UserRound className="h-3 w-3" /> Details
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell className="font-bold">{a.enteredName || "—"}</TableCell>
                      <TableCell className="text-sm">
                        {matched ? (
                          <span>
                            {matched.fullName} · {matched.classSection}
                          </span>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell>
                        {a.adminApproved ? (
                          <Badge className="bg-success/15 text-success">Admin approved</Badge>
                        ) : (
                          <Badge variant="secondary">Blocked</Badge>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
