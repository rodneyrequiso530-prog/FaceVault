import { useMemo, useState } from "react";
import {
  loadClasses,
  saveClasses,
  addClass,
  updateClass,
  deleteClass,
  getClassByName,
  enrolledCount,
} from "@/lib/classes";
import { loadStudents, updateStudent } from "@/lib/db";
import { studentsInRoomNow, recomputeCapacityAlerts } from "@/lib/room-capacity";
import { loadTeachers } from "@/lib/db";
import type { ClassRoom, Student } from "@/lib/types";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogClose,
} from "@/components/ui/dialog";
import {
  DoorOpen,
  Plus,
  Pencil,
  Trash2,
  Users,
  ArrowRight,
  GraduationCap,
  Loader2,
  CheckCircle2,
  AlertTriangle,
} from "lucide-react";

interface Props {
  students: Student[];
  attendance: ReturnType<typeof import("@/lib/db").loadAttendance>;
  onRefresh: () => void;
}

export function ClassesTab({ students, attendance, onRefresh }: Props) {
  const [tick, setTick] = useState(0);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<ClassRoom | null>(null);
  const [moving, setMoving] = useState<ClassRoom | null>(null);
  const [promoting, setPromoting] = useState<ClassRoom | null>(null);

  const classes = useMemo(() => loadClasses(), [tick, students]);
  const teachers = useMemo(() => loadTeachers(), [tick]);

  function refresh() {
    recomputeCapacityAlerts();
    setTick((t) => t + 1);
    onRefresh();
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="flex items-center gap-2 font-display text-xl font-bold">
            <DoorOpen className="h-5 w-5 text-primary" /> Classes & rooms
          </h2>
          <p className="text-sm text-muted-foreground">
            Create classes, set room capacity, and assign teachers.
          </p>
        </div>
        <Button onClick={() => setAdding(true)} className="gap-2">
          <Plus className="h-4 w-4" /> Add class
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {classes.map((c) => {
          const enrolled = enrolledCount(c.name);
          const inRoom = studentsInRoomNow(c.name, students, attendance);
          const teacherNames = c.teacherIds
            .map((id) => teachers.find((t) => t.id === id)?.name)
            .filter(Boolean) as string[];
          const over = c.maxCapacity > 0 && inRoom > c.maxCapacity;
          const full = c.maxCapacity > 0 && inRoom === c.maxCapacity;
          return (
            <Card
              key={c.id}
              className={over ? "border-destructive/50" : full ? "border-warning/50" : ""}
            >
              <CardHeader className="pb-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <CardTitle className="font-display">{c.name}</CardTitle>
                    <p className="text-sm text-muted-foreground">
                      {c.ageGroup} · {c.roomName}
                    </p>
                  </div>
                  <div className="flex gap-1">
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => setEditing(c)}
                      aria-label="Edit"
                    >
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="text-muted-foreground hover:text-destructive"
                      onClick={() => {
                        deleteClass(c.id);
                        refresh();
                      }}
                      aria-label="Delete"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <Stat label="Enrolled" value={`${enrolled}/${c.maxCapacity}`} />
                  <Stat
                    label="In room now"
                    value={`${inRoom}/${c.maxCapacity}`}
                    tone={over ? "danger" : full ? "warning" : "default"}
                  />
                </div>
                {over && (
                  <div className="flex items-center gap-2 rounded-lg bg-destructive/10 px-3 py-2 text-xs font-bold text-destructive">
                    <AlertTriangle className="h-3.5 w-3.5" /> Over capacity
                  </div>
                )}
                {full && !over && (
                  <div className="flex items-center gap-2 rounded-lg bg-warning-soft px-3 py-2 text-xs font-bold text-warning-strong">
                    <Users className="h-3.5 w-3.5" /> Room is full
                  </div>
                )}
                <div className="text-xs text-muted-foreground">
                  {teacherNames.length ? (
                    <span>
                      Teachers:{" "}
                      {teacherNames.map((n, i) => (
                        <span key={n + i}>
                          {i > 0 && ", "}
                          {n}
                        </span>
                      ))}
                    </span>
                  ) : (
                    "No teacher assigned"
                  )}
                </div>
                <div className="flex flex-wrap gap-2 pt-1">
                  <Button
                    variant="outline"
                    size="sm"
                    className="gap-1.5"
                    onClick={() => setMoving(c)}
                  >
                    <ArrowRight className="h-3.5 w-3.5" /> Move student
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="gap-1.5"
                    onClick={() => setPromoting(c)}
                  >
                    <GraduationCap className="h-3.5 w-3.5" /> Promote class
                  </Button>
                </div>
              </CardContent>
            </Card>
          );
        })}
        {classes.length === 0 && (
          <div className="sm:col-span-2 lg:col-span-3 rounded-xl border border-dashed border-border p-10 text-center text-sm text-muted-foreground">
            No classes yet. Add one to start enrolling students.
          </div>
        )}
      </div>

      {adding && <ClassFormDialog onClose={() => setAdding(false)} onSaved={refresh} />}
      {editing && (
        <ClassFormDialog classRoom={editing} onClose={() => setEditing(null)} onSaved={refresh} />
      )}
      {moving && (
        <MoveStudentDialog classRoom={moving} onClose={() => setMoving(null)} onMoved={refresh} />
      )}
      {promoting && (
        <PromoteClassDialog
          classRoom={promoting}
          onClose={() => setPromoting(null)}
          onPromoted={refresh}
        />
      )}
    </div>
  );
}

function Stat({
  label,
  value,
  tone = "default",
}: {
  label: string;
  value: string;
  tone?: "default" | "warning" | "danger";
}) {
  const cls =
    tone === "danger"
      ? "text-destructive"
      : tone === "warning"
        ? "text-warning-strong"
        : "text-foreground";
  return (
    <div className="rounded-lg bg-muted px-3 py-2">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={`font-display text-lg font-bold ${cls}`}>{value}</div>
    </div>
  );
}

function ClassFormDialog({
  classRoom,
  onClose,
  onSaved,
}: {
  classRoom?: ClassRoom;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(classRoom?.name ?? "");
  const [ageGroup, setAgeGroup] = useState(classRoom?.ageGroup ?? "");
  const [roomName, setRoomName] = useState(classRoom?.roomName ?? "");
  const [maxCapacity, setMaxCapacity] = useState(String(classRoom?.maxCapacity ?? 20));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setError(null);
    if (!name.trim() || !roomName.trim()) {
      setError("Class name and room name are required.");
      return;
    }
    const cap = Number(maxCapacity);
    if (!Number.isFinite(cap) || cap < 1) {
      setError("Max capacity must be a number of at least 1.");
      return;
    }
    // Don't allow a duplicate class name.
    const existing = getClassByName(name.trim());
    if (existing && existing.id !== classRoom?.id) {
      setError("A class with this name already exists.");
      return;
    }
    setBusy(true);
    try {
      if (classRoom) {
        updateClass({
          ...classRoom,
          name: name.trim(),
          ageGroup: ageGroup.trim(),
          roomName: roomName.trim(),
          maxCapacity: cap,
        });
      } else {
        addClass({
          name: name.trim(),
          ageGroup: ageGroup.trim(),
          roomName: roomName.trim(),
          teacherIds: [],
          maxCapacity: cap,
        });
      }
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save class.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display">
            {classRoom ? "Edit class" : "Add class"}
          </DialogTitle>
          <DialogDescription>Set the room, age group and maximum capacity.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <Field label="Class / section name" required>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Sunflowers (0–1 yrs)"
            />
          </Field>
          <Field label="Age group">
            <Input
              value={ageGroup}
              onChange={(e) => setAgeGroup(e.target.value)}
              placeholder="0–1"
            />
          </Field>
          <Field label="Room name" required>
            <Input
              value={roomName}
              onChange={(e) => setRoomName(e.target.value)}
              placeholder="Sunflowers Room"
            />
          </Field>
          <Field label="Max capacity (students)" required>
            <Input
              type="number"
              min={1}
              value={maxCapacity}
              onChange={(e) => setMaxCapacity(e.target.value)}
            />
          </Field>
          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">Cancel</Button>
          </DialogClose>
          <Button onClick={submit} disabled={busy} className="gap-2">
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <CheckCircle2 className="h-4 w-4" />
            )}
            {classRoom ? "Save" : "Add class"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function MoveStudentDialog({
  classRoom,
  onClose,
  onMoved,
}: {
  classRoom: ClassRoom;
  onClose: () => void;
  onMoved: () => void;
}) {
  const members = loadStudents().filter((s) => s.classSection === classRoom.name);
  const [studentId, setStudentId] = useState(members[0]?.id ?? "");
  const [target, setTarget] = useState("");

  function submit() {
    const s = members.find((m) => m.id === studentId);
    if (!s || !target) return;
    updateStudent({ ...s, classSection: target });
    onMoved();
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display">Move a student from {classRoom.name}</DialogTitle>
          <DialogDescription>Transfer a child to another class.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          {members.length === 0 ? (
            <p className="text-sm text-muted-foreground">No students enrolled in this class.</p>
          ) : (
            <>
              <Field label="Student">
                <select
                  value={studentId}
                  onChange={(e) => setStudentId(e.target.value)}
                  className="h-9 w-full rounded-md border border-input bg-input px-3 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.fullName}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Move to">
                <select
                  value={target}
                  onChange={(e) => setTarget(e.target.value)}
                  className="h-9 w-full rounded-md border border-input bg-input px-3 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="">Choose a class…</option>
                  {loadClasses()
                    .filter((c) => c.id !== classRoom.id)
                    .map((c) => (
                      <option key={c.id} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                </select>
              </Field>
            </>
          )}
        </div>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">Cancel</Button>
          </DialogClose>
          <Button onClick={submit} disabled={!studentId || !target} className="gap-2">
            <ArrowRight className="h-4 w-4" /> Move student
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PromoteClassDialog({
  classRoom,
  onClose,
  onPromoted,
}: {
  classRoom: ClassRoom;
  onClose: () => void;
  onPromoted: () => void;
}) {
  const all = loadClasses();
  const others = all.filter((c) => c.id !== classRoom.id);
  const [target, setTarget] = useState("");

  function submit() {
    if (!target) return;
    const members = loadStudents().filter((s) => s.classSection === classRoom.name);
    for (const s of members) updateStudent({ ...s, classSection: target });
    onPromoted();
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display">Promote {classRoom.name}</DialogTitle>
          <DialogDescription>
            Move every student in this class to the next class for the new year.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <Field label="Promote to">
            <select
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              className="h-9 w-full rounded-md border border-input bg-input px-3 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option value="">Choose the next class…</option>
              {others.map((c) => (
                <option key={c.id} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
          {target && (
            <p className="text-sm text-muted-foreground">
              {loadStudents().filter((s) => s.classSection === classRoom.name).length} student(s)
              will be moved to {target}.
            </p>
          )}
        </div>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">Cancel</Button>
          </DialogClose>
          <Button onClick={submit} disabled={!target} className="gap-2">
            <GraduationCap className="h-4 w-4" /> Promote class
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Field({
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
