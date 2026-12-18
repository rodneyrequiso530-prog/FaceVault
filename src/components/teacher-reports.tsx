import { useState } from "react";
import type { AttendanceRecord, Student } from "@/lib/types";
import { downloadCSV } from "@/lib/db";
import {
  currentMonth,
  formatMinutes,
  reportToCSV,
  summarizeClasses,
  summarizeStudent,
} from "@/lib/monthly-report";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Download, FileBarChart, Printer } from "lucide-react";

interface TeacherReportsProps {
  students: Student[];
  attendance: AttendanceRecord[];
  /** Class sections this teacher may see; null means all classes (Head Admin). */
  scope: string[] | null;
}

/** Monthly attendance per class and per child, for the teacher dashboard. */
export function TeacherReports({ students, attendance, scope }: TeacherReportsProps) {
  const [month, setMonth] = useState(currentMonth);

  const rows = students
    .filter((s) => !scope || scope.includes(s.classSection))
    .map((s) => summarizeStudent(s, attendance, month))
    .sort(
      (a, b) =>
        a.student.classSection.localeCompare(b.student.classSection) ||
        a.student.fullName.localeCompare(b.student.fullName),
    );
  const classes = summarizeClasses(rows);

  function handleExport() {
    downloadCSV(`nursery-guard-report-${month}.csv`, reportToCSV(rows));
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 font-display">
              <FileBarChart className="h-5 w-5 text-primary" /> Monthly reports
            </CardTitle>
            <p className="text-sm text-muted-foreground">
              {scope ? `Your classes: ${scope.join(", ")}` : "All classes"} · weekdays up to today.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <Input
              type="month"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              className="w-40"
            />
            <Button variant="outline" onClick={handleExport} className="gap-2">
              <Download className="h-4 w-4" /> Export CSV
            </Button>
            <Button variant="outline" onClick={() => window.print()} className="gap-2">
              <Printer className="h-4 w-4" /> Print
            </Button>
          </div>
        </CardHeader>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="font-display">Per class</CardTitle>
        </CardHeader>
        <CardContent className="px-0 sm:px-6">
          {classes.length === 0 ? (
            <EmptyNote text="No students in your classes yet." />
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Class</TableHead>
                    <TableHead>Children</TableHead>
                    <TableHead>Present</TableHead>
                    <TableHead>Late</TableHead>
                    <TableHead>Absent</TableHead>
                    <TableHead>Avg in</TableHead>
                    <TableHead>Avg out</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {classes.map((c) => (
                    <TableRow key={c.classSection}>
                      <TableCell className="font-bold">{c.classSection}</TableCell>
                      <TableCell>{c.children}</TableCell>
                      <TableCell>{c.present}</TableCell>
                      <TableCell className="text-warning">{c.late}</TableCell>
                      <TableCell className="text-muted-foreground">{c.absent}</TableCell>
                      <TableCell>{formatMinutes(c.inMinutes) ?? "—"}</TableCell>
                      <TableCell>{formatMinutes(c.outMinutes) ?? "—"}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
          <p className="mt-2 px-6 text-xs text-muted-foreground sm:px-0">
            Present, late and absent are counted in child-days.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="font-display">Per child</CardTitle>
        </CardHeader>
        <CardContent className="px-0 sm:px-6">
          {rows.length === 0 ? (
            <EmptyNote text="No students in your classes yet." />
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Student</TableHead>
                    <TableHead>Class</TableHead>
                    <TableHead>Present</TableHead>
                    <TableHead>Late</TableHead>
                    <TableHead>Absent</TableHead>
                    <TableHead>Avg in</TableHead>
                    <TableHead>Avg out</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((r) => (
                    <TableRow key={r.student.id}>
                      <TableCell className="font-bold">{r.student.fullName}</TableCell>
                      <TableCell className="text-sm">{r.student.classSection}</TableCell>
                      <TableCell>{r.present}</TableCell>
                      <TableCell className="text-warning">{r.late}</TableCell>
                      <TableCell className="text-muted-foreground">{r.absent}</TableCell>
                      <TableCell>{formatMinutes(r.inMinutes) ?? "—"}</TableCell>
                      <TableCell>{formatMinutes(r.outMinutes) ?? "—"}</TableCell>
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

function EmptyNote({ text }: { text: string }) {
  return (
    <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
      {text}
    </div>
  );
}
