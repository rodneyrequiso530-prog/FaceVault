import { useMemo, useState } from "react";
import { useApp } from "@/components/app-context";
import { AuthForm } from "@/components/auth-form";
import { AdminDashboard } from "@/components/admin-dashboard";
import { TeacherReports } from "@/components/teacher-reports";
import { ClassesTab } from "@/components/classes-tab";
import { TabSwitch } from "@/components/tab-switch";
import { visibleClasses } from "@/lib/monthly-report";
import { loadStudents, loadAttendance } from "@/lib/db";
import type { AttendanceRecord, Student } from "@/lib/types";
import { FileBarChart, LayoutDashboard, DoorOpen } from "lucide-react";

type Tab = "dashboard" | "reports" | "classes";

export function AdminPortal() {
  const { session, admin, hydrated } = useApp();
  const [tick, setTick] = useState(0);
  const [tab, setTab] = useState<Tab>("dashboard");

  const isHead = session?.role === "admin" && session.teacherRole === "head";
  const scope = useMemo(() => visibleClasses(session), [session]);

  const allStudentsRaw = useMemo<Student[]>(
    () => (hydrated ? loadStudents() : []),
    [hydrated, tick],
  );
  const attendance = useMemo<AttendanceRecord[]>(
    () => (hydrated ? loadAttendance() : []),
    [hydrated, tick],
  );
  const allStudents = useMemo<Student[]>(
    () => (scope ? allStudentsRaw.filter((s) => scope.includes(s.classSection)) : allStudentsRaw),
    [allStudentsRaw, scope],
  );

  if (!hydrated) {
    return <div className="h-24 animate-pulse rounded-2xl bg-muted" />;
  }

  if (session?.role !== "admin") {
    return admin?.setupComplete ? (
      <AuthForm mode="login" role="admin" onDone={() => setTick((t) => t + 1)} />
    ) : (
      <AuthForm mode="setup" role="admin" onDone={() => setTick((t) => t + 1)} />
    );
  }

  function refresh() {
    setTick((t) => t + 1);
  }

  const tabOptions: Array<{ value: Tab; label: string; icon: typeof LayoutDashboard }> = [
    { value: "dashboard", label: "Dashboard", icon: LayoutDashboard },
    { value: "reports", label: "Reports", icon: FileBarChart },
  ];
  if (isHead) tabOptions.push({ value: "classes", label: "Classes", icon: DoorOpen });

  return (
    <div className="space-y-6">
      <TabSwitch value={tab} onChange={setTab} options={tabOptions} />

      {tab === "reports" ? (
        <TeacherReports students={allStudents} attendance={attendance} scope={scope} />
      ) : tab === "classes" && isHead ? (
        <ClassesTab students={allStudents} attendance={attendance} onRefresh={refresh} />
      ) : (
        <AdminDashboard students={allStudents} attendance={attendance} onRefresh={refresh} />
      )}
    </div>
  );
}
