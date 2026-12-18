import { useEffect, useMemo, useState } from "react";
import { useApp } from "@/components/app-context";
import { EditStudentDialog } from "@/components/edit-student-dialog";
import { DeleteStudentDialog } from "@/components/delete-student-dialog";
import {
  loadAlerts,
  clearAlerts,
  deleteStudent,
  attendanceToCSV,
  downloadCSV,
  getTodaysCheckIns,
} from "@/lib/db";
import { loadCapacityAlerts, recomputeCapacityAlerts, playAlertSound } from "@/lib/room-capacity";
import type { AttendanceRecord, Student } from "@/lib/types";
import { dateKeyOf, localDateKey } from "@/lib/local-date";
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
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Users,
  UserCheck,
  UserX,
  Search,
  Download,
  Pencil,
  Trash2,
  CalendarDays,
  MailCheck,
  MailX,
  AlertTriangle,
} from "lucide-react";
import {
  StatCard,
  TodaysCheckIns,
  PhotoHistoryDialog,
  DuplicateAlerts,
} from "@/components/admin-parts";
import { CapacityBanner, CapacityAlerts } from "@/components/capacity-parts";
import { SecurityAlertsPanel } from "@/components/security-alerts-panel";

interface Props {
  students: Student[];
  attendance: AttendanceRecord[];
  onRefresh: () => void;
}

export function AdminDashboard({ students, attendance, onRefresh }: Props) {
  const { session } = useApp();
  const isHead = session?.role === "admin" && session.teacherRole === "head";
  const [search, setSearch] = useState("");
  const [classFilter, setClassFilter] = useState("all");
  const [dateFilter, setDateFilter] = useState(localDateKey());
  const [editing, setEditing] = useState<Student | null>(null);
  const [deleting, setDeleting] = useState<Student | null>(null);
  const [alertsTick, setAlertsTick] = useState(0);
  const [capTick, setCapTick] = useState(0);
  const [photoHistoryFor, setPhotoHistoryFor] = useState<Student | null>(null);

  const allStudents = students;
  const scopedIds = useMemo(() => new Set(allStudents.map((s) => s.id)), [allStudents]);
  const todays = useMemo(() => getTodaysCheckIns(), [students, attendance]);
  const alerts = useMemo(() => loadAlerts(), [students, alertsTick]);
  const capacityAlerts = useMemo(
    () => loadCapacityAlerts().filter((a) => scopedIds.has(a.studentId)),
    [students, capTick, scopedIds],
  );
  const activeAlerts = useMemo(() => capacityAlerts.filter((a) => !a.resolved), [capacityAlerts]);
  const overAlerts = activeAlerts.filter((a) => a.kind === "over");
  const fullAlerts = activeAlerts.filter((a) => a.kind === "full");

  useEffect(() => {
    if (overAlerts.length > 0) playAlertSound();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [overAlerts.length]);

  const checkedInIds = useMemo(() => {
    const today = localDateKey();
    return new Set(
      attendance
        .filter((a) => dateKeyOf(a.timestamp) === today && a.type === "checkin")
        .map((a) => a.studentId),
    );
  }, [attendance]);

  const stats = {
    total: allStudents.length,
    checkedIn: allStudents.filter((s) => checkedInIds.has(s.id)).length,
    notIn: allStudents.filter((s) => !checkedInIds.has(s.id)).length,
  };

  const classes = useMemo(
    () => ["all", ...Array.from(new Set(allStudents.map((s) => s.classSection))).sort()],
    [allStudents],
  );

  const filtered = allStudents.filter((s) => {
    if (classFilter !== "all" && s.classSection !== classFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      s.fullName.toLowerCase().includes(q) ||
      s.email.toLowerCase().includes(q) ||
      s.parentName.toLowerCase().includes(q) ||
      s.id.toLowerCase().includes(q)
    );
  });

  const logFiltered = useMemo(() => {
    const byId = new Map(allStudents.map((s) => [s.id, s]));
    let recs = attendance;
    if (dateFilter) recs = recs.filter((a) => dateKeyOf(a.timestamp) === dateFilter);
    if (classFilter !== "all")
      recs = recs.filter((a) => byId.get(a.studentId)?.classSection === classFilter);
    return [...recs]
      .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
      .map((a) => ({ rec: a, student: byId.get(a.studentId) }))
      .filter((r) => r.student);
  }, [attendance, dateFilter, classFilter, allStudents]);

  function handleExport() {
    const recs = logFiltered.map((l) => l.rec);
    const csv = attendanceToCSV(recs, allStudents);
    const suffix = dateFilter ? `_${dateFilter}` : "";
    downloadCSV(`nursery-guard-attendance${suffix}.csv`, csv);
  }

  function handleDeleted() {
    recomputeCapacityAlerts();
    setCapTick((t) => t + 1);
    onRefresh();
  }

  return (
    <>
      <CapacityBanner overAlerts={overAlerts} fullAlerts={fullAlerts} />

      <SecurityAlertsPanel />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard icon={Users} label="Total students" value={stats.total} tone="primary" />
        <StatCard
          icon={UserCheck}
          label="Checked in today"
          value={stats.checkedIn}
          tone="success"
        />
        <StatCard icon={UserX} label="Not yet checked in" value={stats.notIn} tone="muted" />
      </div>

      <TodaysCheckIns records={todays} students={allStudents} onSelect={setPhotoHistoryFor} />

      <CapacityAlerts
        alerts={capacityAlerts}
        onRecompute={() => {
          recomputeCapacityAlerts();
          setCapTick((t) => t + 1);
        }}
      />

      <DuplicateAlerts
        alerts={alerts.filter((a) => a.matchedStudentId && scopedIds.has(a.matchedStudentId))}
        students={allStudents}
        onClear={() => {
          clearAlerts();
          setAlertsTick((t) => t + 1);
        }}
      />

      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="font-display">Students</CardTitle>
            <p className="text-sm text-muted-foreground">
              Search, filter by class, and manage each child's record.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search students…"
                className="w-48 pl-8"
              />
            </div>
            <select
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              className="h-9 rounded-md border border-input bg-input px-3 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {classes.map((c) => (
                <option key={c} value={c}>
                  {c === "all" ? "All classes" : c}
                </option>
              ))}
            </select>
          </div>
        </CardHeader>
        <CardContent className="px-0 sm:px-6">
          {allStudents.length === 0 ? (
            <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-border p-10 text-center">
              <Users className="h-7 w-7 text-muted-foreground" />
              <p className="text-sm text-muted-foreground">
                {isHead
                  ? "No students yet. Register one from the Register tab."
                  : "No students are assigned to your classes yet. Ask the Head Admin to assign you a class."}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Student</TableHead>
                    <TableHead>Class</TableHead>
                    <TableHead>Guardian</TableHead>
                    <TableHead>Registered</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="w-24 text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map((s) => (
                    <TableRow key={s.id}>
                      <TableCell>
                        <div className="flex items-center gap-3">
                          <img
                            src={s.profilePhoto}
                            alt={s.fullName}
                            className="h-10 w-10 rounded-full border border-border object-cover"
                          />
                          <div>
                            <div className="flex items-center gap-1.5 font-bold">
                              {s.allergies?.trim() && (
                                <AlertTriangle className="h-3.5 w-3.5 text-warning" />
                              )}
                              {s.fullName}
                            </div>
                            <div className="font-mono text-xs text-muted-foreground">{s.id}</div>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="text-sm">{s.classSection}</TableCell>
                      <TableCell className="text-sm">
                        <div>{s.parentName}</div>
                        <div className="text-xs text-muted-foreground">{s.email}</div>
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {new Date(s.createdAt).toLocaleDateString()}
                      </TableCell>
                      <TableCell>
                        {s.status === "active" ? (
                          <Badge className="bg-success/15 text-success">Active</Badge>
                        ) : (
                          <Badge variant="secondary">Inactive</Badge>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => setEditing(s)}
                          aria-label={`Edit ${s.fullName}`}
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                        {isHead && (
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => setDeleting(s)}
                            aria-label={`Delete ${s.fullName}`}
                            className="text-muted-foreground hover:text-destructive"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                  {filtered.length === 0 && (
                    <TableRow>
                      <TableCell
                        colSpan={6}
                        className="py-8 text-center text-sm text-muted-foreground"
                      >
                        No students match "{search}".
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 font-display">
              <CalendarDays className="h-5 w-5 text-primary" /> Attendance log
            </CardTitle>
            <p className="text-sm text-muted-foreground">Filter by date and class, then export.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              type="date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              className="w-40"
            />
            <Button onClick={handleExport} variant="outline" className="gap-2">
              <Download className="h-4 w-4" /> Export CSV
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {logFiltered.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
              No check-ins for {dateFilter}.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Photo</TableHead>
                    <TableHead>Time</TableHead>
                    <TableHead>Student</TableHead>
                    <TableHead>Class</TableHead>
                    <TableHead>Guardian</TableHead>
                    <TableHead>Notification</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {logFiltered.map(({ rec, student }) => (
                    <TableRow key={rec.id}>
                      <TableCell>
                        {rec.photo ? (
                          <img
                            src={rec.photo}
                            alt={`Check-in photo of ${student?.fullName ?? ""}`}
                            className="h-10 w-10 rounded-lg border border-border object-cover"
                          />
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell className="text-sm">
                        {new Date(rec.timestamp).toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </TableCell>
                      <TableCell className="font-bold">{student?.fullName}</TableCell>
                      <TableCell className="text-sm">{student?.classSection}</TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {student?.parentName}
                      </TableCell>
                      <TableCell>
                        {rec.notificationStatus === "sent" ? (
                          <Badge className="gap-1 bg-success/15 text-success">
                            <MailCheck className="h-3 w-3" /> Sent
                          </Badge>
                        ) : (
                          <Badge variant="secondary" className="gap-1 text-muted-foreground">
                            <MailX className="h-3 w-3" /> Failed
                          </Badge>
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

      {editing && (
        <EditStudentDialog
          student={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            onRefresh();
            setEditing(null);
          }}
        />
      )}
      {deleting && (
        <DeleteStudentDialog
          student={deleting}
          onClose={() => setDeleting(null)}
          onDeleted={() => {
            deleteStudent(deleting.id);
            handleDeleted();
            setDeleting(null);
          }}
        />
      )}

      {photoHistoryFor && (
        <PhotoHistoryDialog student={photoHistoryFor} onClose={() => setPhotoHistoryFor(null)} />
      )}
    </>
  );
}
