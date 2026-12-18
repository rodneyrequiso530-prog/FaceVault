import { useEffect, useState } from "react";
import { useApp } from "@/components/app-context";
import { AuthForm } from "@/components/auth-form";
import { getStudent, getAttendanceForStudent, getGuardian } from "@/lib/db";
import {
  getNotificationsForGuardian,
  getUnreadCountForGuardian,
  markAllNotificationsReadForGuardian,
  getAnnouncementsForGuardian,
  getUnreadAnnouncementCount,
  markAnnouncementRead,
  getAbsenceReply,
} from "@/lib/guardian-portal-helpers";
import { getStudentsForGuardian } from "@/lib/guardians";
import { addAbsenceReply } from "@/lib/db";
import type { GuardianNotification, Announcement, Student } from "@/lib/types";
import { localDateKey } from "@/lib/local-date";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { TabSwitch } from "@/components/tab-switch";
import { GuardianReport } from "@/components/guardian-report";
import {
  Bell,
  Clock,
  MailCheck,
  MailX,
  Camera,
  Users,
  HeartPulse,
  AlertTriangle,
  Megaphone,
  ChevronRight,
  ChevronLeft,
  FileBarChart,
} from "lucide-react";

export function StudentPortal() {
  const { session, hydrated } = useApp();
  const [readTick, setReadTick] = useState(0);
  const [activeStudentId, setActiveStudentId] = useState<string | null>(null);
  const [tab, setTab] = useState<"home" | "reports">("home");

  useEffect(() => {
    if (session?.role !== "student") return;
    const t = window.setTimeout(() => {
      markAllNotificationsReadForGuardian(session.guardianId);
      setReadTick((x) => x + 1);
    }, 1500);
    return () => window.clearTimeout(t);
  }, [session]);

  if (!hydrated) {
    return <div className="h-24 animate-pulse rounded-2xl bg-muted" />;
  }

  if (session?.role !== "student") {
    return <AuthForm mode="login" role="student" onDone={() => {}} />;
  }

  const guardian = getGuardian(session.guardianId);
  if (!guardian) {
    return <AuthForm mode="login" role="student" onDone={() => {}} />;
  }

  const children = getStudentsForGuardian(guardian.id);
  if (children.length === 0) {
    return (
      <Card className="mx-auto max-w-md">
        <CardContent className="p-8 text-center text-sm text-muted-foreground">
          No children are linked to your account. Please see the teacher.
        </CardContent>
      </Card>
    );
  }

  const currentId = activeStudentId ?? children[0]!.id;
  const student = getStudent(currentId);
  if (!student) return null;

  const notifications = getNotificationsForGuardian(guardian.id);
  const announcements = getAnnouncementsForGuardian(guardian.id);
  const unreadNotifs = readTick >= 0 ? getUnreadCountForGuardian(guardian.id) : 0;
  const unreadAnn = readTick >= 0 ? getUnreadAnnouncementCount(guardian.id) : 0;
  const history = getAttendanceForStudent(student.id);

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      {/* sibling switcher */}
      {children.length > 1 && (
        <Card>
          <CardContent className="flex items-center gap-2 overflow-x-auto p-3">
            <Users className="h-5 w-5 shrink-0 text-primary" />
            {children.map((c) => (
              <button
                key={c.id}
                onClick={() => setActiveStudentId(c.id)}
                className={`flex shrink-0 items-center gap-2 rounded-full px-3 py-1.5 text-sm font-semibold transition-colors ${
                  c.id === currentId
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted text-muted-foreground hover:bg-accent-soft"
                }`}
              >
                <img
                  src={c.profilePhoto}
                  alt={c.fullName}
                  className="h-6 w-6 rounded-full border border-border object-cover"
                />
                {c.fullName.split(/\s+/)[0]}
              </button>
            ))}
          </CardContent>
        </Card>
      )}

      <TabSwitch
        value={tab}
        onChange={setTab}
        options={[
          { value: "home", label: "Overview", icon: Users },
          { value: "reports", label: "Reports", icon: FileBarChart },
        ]}
      />

      {tab === "reports" ? (
        <GuardianReport student={student} attendance={history} />
      ) : (
        <>
          {/* announcements */}
          <AnnouncementsCard
            announcements={announcements}
            unread={unreadAnn}
            guardianId={guardian.id}
            onRead={() => setReadTick((x) => x + 1)}
          />

          {/* notifications */}
          <NotificationsCard notifications={notifications} unread={unreadNotifs} />

          {/* profile */}
          <Card>
            <CardHeader className="flex flex-row items-center gap-4">
              <img
                src={student.profilePhoto}
                alt={student.fullName}
                className="h-20 w-20 rounded-2xl border border-border object-cover"
              />
              <div>
                <CardTitle className="font-display text-2xl">{student.fullName}</CardTitle>
                <p className="text-sm text-muted-foreground">{student.classSection}</p>
                <p className="font-mono text-xs text-muted-foreground">Student ID {student.id}</p>
              </div>
            </CardHeader>
            <CardContent className="grid gap-3 text-sm sm:grid-cols-2">
              <Info label="Date of birth" value={student.birthdate} />
              <Info label="Guardian" value={student.parentName} />
              <Info label="Phone" value={student.phone || "—"} />
              <Info label="Email" value={student.email} />
              <Info label="Address" value={student.address || "—"} />
              <Info label="Emergency contact" value={student.emergencyContact || "—"} />
            </CardContent>
          </Card>

          {/* emergency info */}
          <EmergencyInfoCard student={student} />

          {/* absence reply */}
          <AbsenceReplyCard student={student} />

          {/* check-in history */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 font-display">
                <Camera className="h-5 w-5 text-primary" /> Check-in / check-out history
              </CardTitle>
            </CardHeader>
            <CardContent>
              {history.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  No check-ins recorded yet.
                </p>
              ) : (
                <ul className="divide-y divide-border">
                  {history.map((r) => (
                    <li key={r.id} className="flex items-center gap-3 py-3">
                      {r.photo ? (
                        <img
                          src={r.photo}
                          alt={`${r.type} photo of ${student.fullName}`}
                          className="h-12 w-12 rounded-xl border border-border object-cover"
                        />
                      ) : (
                        <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-border bg-muted text-muted-foreground">
                          <Camera className="h-5 w-5" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 font-bold">
                          {r.type === "checkin" ? "Checked in" : "Checked out"}
                          {r.late && <Badge className="bg-warning/15 text-warning">Late</Badge>}
                          {r.pickedUpBy && (
                            <span className="text-xs font-normal text-muted-foreground">
                              · picked up by {r.pickedUpBy}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
                          <Clock className="h-3.5 w-3.5" />
                          {new Date(r.timestamp).toLocaleString([], {
                            month: "short",
                            day: "numeric",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </div>
                      </div>
                      {r.notificationStatus === "sent" ? (
                        <Badge className="gap-1 bg-success/15 text-success">
                          <MailCheck className="h-3 w-3" /> Notified
                        </Badge>
                      ) : (
                        <Badge variant="secondary" className="gap-1 text-muted-foreground">
                          <MailX className="h-3 w-3" /> —
                        </Badge>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}

function EmergencyInfoCard({ student }: { student: Student }) {
  const has = student.allergies || student.medicalNotes || student.doctorContact;
  if (!has) return null;
  return (
    <Card className="border-warning/30">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 font-display text-warning">
          <HeartPulse className="h-5 w-5" /> Emergency & medical info
        </CardTitle>
      </CardHeader>
      <CardContent className="grid gap-3 text-sm sm:grid-cols-2">
        {student.allergies && (
          <div className="rounded-lg bg-warning/10 p-3">
            <div className="flex items-center gap-1.5 text-xs font-bold uppercase text-warning">
              <AlertTriangle className="h-3.5 w-3.5" /> Allergies
            </div>
            <div className="mt-0.5">{student.allergies}</div>
          </div>
        )}
        {student.medicalNotes && <Info label="Medical notes" value={student.medicalNotes} />}
        {student.doctorContact && <Info label="Doctor contact" value={student.doctorContact} />}
        {student.emergencyContact && (
          <Info label="Emergency contact" value={student.emergencyContact} />
        )}
      </CardContent>
    </Card>
  );
}

function AbsenceReplyCard({ student }: { student: Student }) {
  const today = localDateKey();
  const existing = getAbsenceReply(student.id, today);
  const [open, setOpen] = useState(false);
  const [type, setType] = useState<"absent" | "late">(existing?.type ?? "absent");
  const [reason, setReason] = useState(existing?.reason ?? "");
  const [saved, setSaved] = useState(!!existing);

  function submit() {
    addAbsenceReply({
      id: crypto.randomUUID(),
      studentId: student.id,
      date: today,
      type,
      reason: reason.trim(),
      timestamp: new Date().toISOString(),
    });
    setSaved(true);
    setOpen(false);
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 font-display">
          <Clock className="h-5 w-5 text-primary" /> Absence / running late
        </CardTitle>
      </CardHeader>
      <CardContent>
        {saved && !open ? (
          <div className="flex items-center justify-between gap-3 rounded-lg bg-muted/40 p-3 text-sm">
            <span>
              You've reported{" "}
              <strong>{existing?.type === "late" ? "running late" : "absent today"}</strong>
              {existing?.reason ? ` — ${existing.reason}` : ""}.
            </span>
            <Button variant="ghost" size="sm" onClick={() => setOpen(true)}>
              Update
            </Button>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex gap-2">
              <Button
                variant={type === "absent" ? "default" : "outline"}
                size="sm"
                onClick={() => setType("absent")}
              >
                Absent today
              </Button>
              <Button
                variant={type === "late" ? "default" : "outline"}
                size="sm"
                onClick={() => setType("late")}
              >
                Running late
              </Button>
            </div>
            <Textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Reason (optional)"
              className="min-h-[60px]"
            />
            <div className="flex gap-2">
              <Button size="sm" onClick={submit} className="gap-2">
                Submit
              </Button>
              {existing && (
                <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>
                  Cancel
                </Button>
              )}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function AnnouncementsCard({
  announcements,
  unread,
  guardianId,
  onRead,
}: {
  announcements: Announcement[];
  unread: number;
  guardianId: string;
  onRead: () => void;
}) {
  const [expanded, setExpanded] = useState<string | null>(null);
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 font-display">
          <Megaphone className="h-5 w-5 text-primary" /> Announcements
          {unread > 0 && <Badge className="bg-primary text-primary-foreground">{unread} new</Badge>}
        </CardTitle>
      </CardHeader>
      <CardContent>
        {announcements.length === 0 ? (
          <p className="py-4 text-center text-sm text-muted-foreground">No announcements yet.</p>
        ) : (
          <ul className="divide-y divide-border">
            {announcements.slice(0, 6).map((a) => {
              const isUnread = !a.readBy.includes(guardianId);
              const isOpen = expanded === a.id;
              return (
                <li key={a.id} className="py-3">
                  <button
                    onClick={() => {
                      setExpanded(isOpen ? null : a.id);
                      if (isUnread) {
                        markAnnouncementRead(a.id, guardianId);
                        onRead();
                      }
                    }}
                    className="flex w-full items-start gap-2 text-left"
                  >
                    {isOpen ? (
                      <ChevronDown className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                    ) : (
                      <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-bold">{a.title}</span>
                        {isUnread && <span className="h-2 w-2 rounded-full bg-primary" />}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {a.scope === "school" ? "Whole school" : a.scope} ·{" "}
                        {new Date(a.timestamp).toLocaleDateString([], {
                          month: "short",
                          day: "numeric",
                        })}
                      </div>
                      {isOpen && <p className="mt-2 text-sm text-muted-foreground">{a.body}</p>}
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function ChevronDown(props: React.ComponentProps<typeof ChevronLeft>) {
  return <ChevronLeft {...props} className={`${props.className ?? ""} -rotate-90`} />;
}

function NotificationsCard({
  notifications,
  unread,
}: {
  notifications: GuardianNotification[];
  unread: number;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 font-display">
          <Bell className="h-5 w-5 text-primary" /> Notifications
          {unread > 0 && <Badge className="bg-primary text-primary-foreground">{unread} new</Badge>}
        </CardTitle>
      </CardHeader>
      <CardContent>
        {notifications.length === 0 ? (
          <p className="py-4 text-center text-sm text-muted-foreground">
            No notifications yet. You'll be notified here each time your child checks in or out.
          </p>
        ) : (
          <ul className="divide-y divide-border">
            {notifications.slice(0, 12).map((n) => (
              <li
                key={n.id}
                className={`flex items-start gap-3 py-3 ${!n.read ? "bg-primary/5 -mx-2 rounded-lg px-2" : ""}`}
              >
                <span
                  className={`mt-1 h-2 w-2 shrink-0 rounded-full ${!n.read ? "bg-primary" : "bg-transparent"}`}
                />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">{n.message}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {new Date(n.timestamp).toLocaleString([], {
                      month: "short",
                      day: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-muted/40 p-3">
      <div className="text-xs font-bold uppercase text-muted-foreground">{label}</div>
      <div className="mt-0.5">{value}</div>
    </div>
  );
}
