import { useState } from "react";
import type { AttendanceRecord, Student } from "@/lib/types";
import { currentMonth, formatMinutes, summarizeStudent, type DayRow } from "@/lib/monthly-report";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { FileBarChart, Printer } from "lucide-react";

/** Monthly attendance for one child, shown to their guardian. */
export function GuardianReport({
  student,
  attendance,
}: {
  student: Student;
  attendance: AttendanceRecord[];
}) {
  const [month, setMonth] = useState(currentMonth);
  const summary = summarizeStudent(student, attendance, month);
  const avgIn = formatMinutes(summary.inMinutes) ?? "—";
  const avgOut = formatMinutes(summary.outMinutes) ?? "—";

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 font-display">
              <FileBarChart className="h-5 w-5 text-primary" /> Monthly report
            </CardTitle>
            <p className="text-sm text-muted-foreground">
              {student.fullName} · {student.classSection}
            </p>
          </div>
          <div className="flex items-center gap-2 print:hidden">
            <Input
              type="month"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              className="w-40"
            />
            <Button variant="outline" onClick={() => window.print()} className="gap-2">
              <Printer className="h-4 w-4" /> Print
            </Button>
          </div>
        </CardHeader>
      </Card>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <StatTile label="Days present" value={String(summary.present)} />
        <StatTile label="Late" value={String(summary.late)} tone="text-warning-strong" />
        <StatTile label="Absent" value={String(summary.absent)} tone="text-muted-foreground" />
        <StatTile label="Avg check-in" value={avgIn} />
        <StatTile label="Avg check-out" value={avgOut} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="font-display">Day by day</CardTitle>
        </CardHeader>
        <CardContent className="px-0 sm:px-6">
          {summary.days.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
              No school days to report yet this month.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Check-in</TableHead>
                    <TableHead>Check-out</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {summary.days.map((d) => (
                    <TableRow key={d.date}>
                      <TableCell className="text-sm font-bold">{formatDay(d.date)}</TableCell>
                      <TableCell>
                        <StatusBadge status={d.status} />
                      </TableCell>
                      <TableCell className="text-sm">{d.checkIn ?? "—"}</TableCell>
                      <TableCell className="text-sm">{d.checkOut ?? "—"}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function formatDay(date: string): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString([], {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

function StatusBadge({ status }: { status: DayRow["status"] }) {
  if (status === "late") return <Badge className="bg-warning-soft text-warning-strong">Late</Badge>;
  if (status === "present") return <Badge className="bg-success/15 text-success">Present</Badge>;
  return (
    <Badge variant="secondary" className="text-muted-foreground">
      Absent
    </Badge>
  );
}

function StatTile({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div className="rounded-2xl border border-border bg-card p-3 shadow-sm">
      <div className="text-xs font-bold uppercase text-muted-foreground">{label}</div>
      <div className={`mt-1 font-display text-xl font-bold ${tone ?? "text-foreground"}`}>
        {value}
      </div>
    </div>
  );
}
