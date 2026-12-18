import { useMemo, useState } from "react";
import { useApp } from "@/components/app-context";
import { AuthForm } from "@/components/auth-form";
import { loadTeachers, addTeacher, deleteTeacher, updateTeacher } from "@/lib/db";
import { createTeacher } from "@/lib/teachers";
import type { Teacher } from "@/lib/types";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogClose,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { UserCog, Plus, Trash2, Loader2, CheckCircle2 } from "lucide-react";

const CLASSES = [
  "Sunflowers (0–1 yrs)",
  "Daisies (1–2 yrs)",
  "Bluebells (2–3 yrs)",
  "Tulips (3–4 yrs)",
  "Rainbows (pre-K)",
];

export function TeachersPage() {
  const { session, hydrated } = useApp();
  const [tick, setTick] = useState(0);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Teacher | null>(null);

  const teachers = useMemo(() => (hydrated ? loadTeachers() : []), [hydrated, tick]);

  if (!hydrated) return <div className="h-24 animate-pulse rounded-2xl bg-muted" />;
  if (session?.role !== "admin" || session.teacherRole !== "head") {
    return <AuthForm mode="login" role="admin" onDone={() => {}} />;
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="flex items-center gap-2 font-display text-2xl font-bold">
            <UserCog className="h-6 w-6 text-primary" /> Teachers
          </h1>
          <p className="text-sm text-muted-foreground">Add teachers and assign them to classes.</p>
        </div>
        <Button onClick={() => setAdding(true)} className="gap-2">
          <Plus className="h-4 w-4" /> Add teacher
        </Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {teachers.map((t) => (
          <Card key={t.id}>
            <CardContent className="flex items-center justify-between gap-3 p-4">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="truncate font-bold">{t.name}</span>
                  <Badge
                    className={
                      t.role === "head"
                        ? "bg-primary/15 text-primary"
                        : "bg-muted text-muted-foreground"
                    }
                  >
                    {t.role === "head" ? "Head Admin" : "Teacher"}
                  </Badge>
                </div>
                <div className="truncate text-sm text-muted-foreground">{t.email}</div>
                <div className="mt-1 flex flex-wrap gap-1">
                  {t.assignedClasses.length === 0 ? (
                    <span className="text-xs text-muted-foreground">All classes</span>
                  ) : (
                    t.assignedClasses.map((c) => (
                      <span
                        key={c}
                        className="rounded bg-muted px-1.5 py-0.5 text-xs text-muted-foreground"
                      >
                        {c}
                      </span>
                    ))
                  )}
                </div>
              </div>
              {t.role !== "head" && (
                <div className="flex flex-col gap-1">
                  <Button variant="ghost" size="sm" onClick={() => setEditing(t)}>
                    Edit
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-destructive"
                    onClick={() => {
                      deleteTeacher(t.id);
                      setTick((x) => x + 1);
                    }}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>
        ))}
      </div>

      {adding && (
        <TeacherFormDialog
          onClose={() => setAdding(false)}
          onSaved={() => {
            setTick((x) => x + 1);
            setAdding(false);
          }}
        />
      )}
      {editing && (
        <EditTeacherDialog
          teacher={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setTick((x) => x + 1);
            setEditing(null);
          }}
        />
      )}
    </div>
  );
}

function TeacherFormDialog({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [classes, setClasses] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setError(null);
    if (!name.trim() || !email.trim() || !password) {
      setError("Name, email and password are required.");
      return;
    }
    if (password.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }
    setBusy(true);
    try {
      await createTeacher(name, email, password, "teacher", classes);
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create teacher.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display">Add teacher</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="grid gap-1.5">
            <Label>Name</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="grid gap-1.5">
            <Label>Email</Label>
            <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div className="grid gap-1.5">
            <Label>Password</Label>
            <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          <div className="grid gap-1.5">
            <Label>Assigned classes</Label>
            <div className="flex flex-wrap gap-2">
              {CLASSES.map((c) => (
                <button
                  key={c}
                  onClick={() =>
                    setClasses((p) => (p.includes(c) ? p.filter((x) => x !== c) : [...p, c]))
                  }
                  className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                    classes.includes(c)
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted text-muted-foreground"
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>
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
            Add teacher
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function EditTeacherDialog({
  teacher,
  onClose,
  onSaved,
}: {
  teacher: Teacher;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [classes, setClasses] = useState<string[]>(teacher.assignedClasses);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display">Edit {teacher.name}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {CLASSES.map((c) => (
              <button
                key={c}
                onClick={() =>
                  setClasses((p) => (p.includes(c) ? p.filter((x) => x !== c) : [...p, c]))
                }
                className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                  classes.includes(c)
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted text-muted-foreground"
                }`}
              >
                {c}
              </button>
            ))}
          </div>
        </div>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">Cancel</Button>
          </DialogClose>
          <Button
            onClick={() => {
              updateTeacher({ ...teacher, assignedClasses: classes });
              onSaved();
            }}
            className="gap-2"
          >
            <CheckCircle2 className="h-4 w-4" /> Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
void addTeacher;
