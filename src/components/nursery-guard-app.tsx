import { useEffect, useState } from "react";
import { AppContext, type View } from "@/components/app-context";
import { Landing } from "@/components/landing";
import { StudentRegistration } from "@/components/student-registration";
import { FaceCheckIn } from "@/components/face-checkin";
import { FaceCheckOut } from "@/components/face-checkout";
import { KioskMode } from "@/components/kiosk-mode";
import { AdminPortal } from "@/components/admin-portal";
import { TeachersPage } from "@/components/teachers";
import { SettingsPage } from "@/components/settings";
import { StudentPortal } from "@/components/student-portal";
import { loadAdmin, loadSession, saveSession, clearSession } from "@/lib/db";
import { migrateLegacy } from "@/lib/migrate";
import type { Admin, Session } from "@/lib/types";
import {
  Shield,
  ShieldCheck,
  Home,
  UserPlus,
  ScanFace,
  LogOut,
  GraduationCap,
  Users,
  Monitor,
  UserCog,
  Settings as SettingsIcon,
  Menu,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export function NurseryGuardApp() {
  const [view, setView] = useState<View>("home");
  const [session, setSessionState] = useState<Session>(null);
  const [admin, setAdmin] = useState<Admin | null>(null);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    migrateLegacy();
    setSessionState(loadSession());
    setAdmin(loadAdmin());
    setHydrated(true);
  }, []);

  function navigate(v: View) {
    setView(v);
    if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function setSession(s: Session) {
    if (s) saveSession(s);
    else clearSession();
    setSessionState(s);
  }

  function refreshAdmin() {
    setAdmin(loadAdmin());
  }

  const ctx = {
    view,
    navigate,
    session,
    setSession,
    admin,
    refreshAdmin,
    hydrated,
  };

  const isAdmin = session?.role === "admin";
  const isStudent = session?.role === "student";
  const isHead = session?.role === "admin" && session.teacherRole === "head";

  const navItems: Array<{ id: View; label: string; icon: typeof Home; show: boolean }> = [
    { id: "home", label: "Home", icon: Home, show: true },
    { id: "register", label: "Register", icon: UserPlus, show: true },
    { id: "checkin", label: "Check-In", icon: ScanFace, show: true },
    { id: "checkout", label: "Check-Out", icon: LogOut, show: true },
    { id: "kiosk", label: "Kiosk", icon: Monitor, show: true },
    { id: "admin", label: "Teacher", icon: GraduationCap, show: !isAdmin },
    { id: "student", label: "Guardian", icon: Users, show: !isStudent },
  ];

  // Unified nav list used by both the compact desktop bar and the mobile menu.
  const allNav: Array<{ id: View; label: string; icon: typeof Home; accent?: boolean }> = [
    ...navItems.filter((n) => n.show).map((n) => ({ id: n.id, label: n.label, icon: n.icon })),
  ];
  if (isAdmin) {
    allNav.push({ id: "admin", label: "Dashboard", icon: ShieldCheck, accent: true });
    if (isHead) {
      allNav.push({ id: "teachers", label: "Teachers", icon: UserCog, accent: true });
      allNav.push({ id: "settings", label: "Settings", icon: SettingsIcon, accent: true });
    }
  }
  if (isStudent) {
    allNav.push({ id: "student", label: "My Profile", icon: Users, accent: true });
  }

  return (
    <AppContext.Provider value={ctx}>
      <div className="relative min-h-screen bg-background">
        {/* soft decorative blobs */}
        <div className="pointer-events-none fixed inset-0 overflow-hidden">
          <div className="absolute -left-24 -top-24 h-72 w-72 rounded-full bg-primary/10 blur-3xl" />
          <div className="absolute -right-24 top-1/3 h-80 w-80 rounded-full bg-accent/20 blur-3xl" />
        </div>

        <div className="relative mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:py-8">
          {/* header */}
          <header className="mb-6 flex items-center justify-between gap-3">
            {/* logo — never wraps */}
            <button
              onClick={() => navigate("home")}
              className="flex shrink-0 items-center gap-2.5 whitespace-nowrap text-left"
            >
              <span className="pulse-ring flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow">
                <Shield className="h-5 w-5" />
              </span>
              <span className="whitespace-nowrap">
                <span className="block font-display text-xl font-bold leading-none tracking-tight">
                  Nursery-Guard
                </span>
                <span className="block text-xs font-semibold text-muted-foreground">
                  Little Sprouts Nursery School
                </span>
              </span>
            </button>

            {/* desktop nav — compact, single line */}
            <nav className="hidden items-center gap-1 xl:flex">
              {allNav.map(({ id, label, icon: Icon, accent }) => {
                const active = view === id;
                return (
                  <button
                    key={id}
                    onClick={() => navigate(id)}
                    className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1.5 text-[0.875rem] font-semibold transition-colors ${
                      accent
                        ? active
                          ? "bg-accent text-accent-foreground shadow"
                          : "bg-accent-soft text-accent-foreground hover:bg-accent"
                        : active
                          ? "bg-primary text-primary-foreground shadow"
                          : "bg-card text-foreground shadow-sm hover:bg-accent-soft"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {label}
                  </button>
                );
              })}
              {(isAdmin || isStudent) && (
                <button
                  onClick={() => {
                    setSession(null);
                    navigate("home");
                  }}
                  className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-border bg-card px-2.5 py-1.5 text-xs font-semibold text-muted-foreground shadow-sm transition-colors hover:text-destructive"
                >
                  <LogOut className="h-3.5 w-3.5" /> Logout
                </button>
              )}
            </nav>

            {/* mobile/tablet nav — hamburger menu, never wraps to a second row */}
            <div className="xl:hidden">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    aria-label="Open menu"
                    className="inline-flex items-center justify-center rounded-full bg-primary p-2.5 text-primary-foreground shadow"
                  >
                    <Menu className="h-5 w-5" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-52">
                  {allNav.map(({ id, label, icon: Icon }) => (
                    <DropdownMenuItem
                      key={id}
                      onSelect={() => navigate(id)}
                      className={`gap-2 ${view === id ? "font-bold" : ""}`}
                    >
                      <Icon className="h-4 w-4" /> {label}
                    </DropdownMenuItem>
                  ))}
                  {(isAdmin || isStudent) && (
                    <DropdownMenuItem
                      onSelect={() => {
                        setSession(null);
                        navigate("home");
                      }}
                      className="gap-2 text-destructive"
                    >
                      <LogOut className="h-4 w-4" /> Logout
                    </DropdownMenuItem>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </header>

          {/* current view */}
          <main className="pb-10">
            {view === "home" && <Landing />}
            {view === "register" && <StudentRegistration />}
            {view === "checkin" && <FaceCheckIn />}
            {view === "checkout" && <FaceCheckOut />}
            {view === "kiosk" && <KioskMode />}
            {view === "admin" && <AdminPortal />}
            {view === "teachers" && <TeachersPage />}
            {view === "settings" && <SettingsPage />}
            {view === "student" && <StudentPortal />}
          </main>

          <footer className="border-t border-border pt-5 text-center text-xs text-muted-foreground">
            Little Sprouts Nursery School · 123 Garden Lane, Springfield · (555) 010-2024 ·
            hello@littlesprouts.edu
            <div className="mt-1.5">
              Demo — student data is stored locally in this browser. Enable Cloud for real saved
              accounts.
            </div>
          </footer>
        </div>
      </div>
    </AppContext.Provider>
  );
}
