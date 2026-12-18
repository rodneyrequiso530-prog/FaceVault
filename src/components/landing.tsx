import { useApp } from "@/components/app-context";
import { Card, CardContent } from "@/components/ui/card";
import { UserPlus, ScanFace, GraduationCap, Users, ShieldCheck, Sparkles } from "lucide-react";

export function Landing() {
  const { navigate, admin, session } = useApp();

  const cards = [
    {
      view: "register" as const,
      icon: UserPlus,
      title: "Register a student",
      desc: "Guardians enroll a child with their details and 3 face photos.",
      tone: "primary",
    },
    {
      view: "checkin" as const,
      icon: ScanFace,
      title: "Face Check-In",
      desc: "Open the camera at the door and check a student in by face.",
      tone: "accent",
    },
    {
      view: "admin" as const,
      icon: GraduationCap,
      title: session?.role === "admin" ? "Teacher dashboard" : "Teacher portal",
      desc: admin?.setupComplete
        ? "Sign in to manage students, faces, and attendance."
        : "Set up the teacher account to start managing the school.",
      tone: "primary",
    },
    {
      view: "student" as const,
      icon: Users,
      title: session?.role === "student" ? "My profile" : "Guardian portal",
      desc: "Sign in to view your child's profile and check-in history.",
      tone: "accent",
    },
  ];

  return (
    <div className="space-y-8">
      {/* hero */}
      <section className="overflow-hidden rounded-3xl border border-border bg-gradient-to-br from-primary/10 via-card to-accent/20 p-8 sm:p-12">
        <div className="flex items-center gap-2 text-sm font-semibold text-primary">
          <Sparkles className="h-4 w-4" />
          Safe, friendly attendance for little learners
        </div>
        <h1 className="mt-4 max-w-2xl font-display text-4xl font-bold leading-tight tracking-tight sm:text-5xl">
          Know every child is checked in, safe and sound.
        </h1>
        <p className="mt-4 max-w-xl text-base text-muted-foreground">
          Nursery-Guard recognizes students by face at the classroom door, logs attendance
          automatically, and keeps each child's information private to their family and teacher.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <button
            onClick={() => navigate("checkin")}
            className="inline-flex items-center gap-2 rounded-full bg-primary px-6 py-3 text-sm font-bold text-primary-foreground shadow transition-colors hover:bg-primary/90"
          >
            <ScanFace className="h-4 w-4" /> Start a check-in
          </button>
          <button
            onClick={() => navigate("register")}
            className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-6 py-3 text-sm font-bold text-foreground shadow-sm transition-colors hover:bg-accent/30"
          >
            <UserPlus className="h-4 w-4" /> Register a student
          </button>
        </div>
      </section>

      {/* action cards */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map(({ view, icon: Icon, title, desc, tone }) => (
          <button key={view} onClick={() => navigate(view)} className="group text-left">
            <Card className="h-full transition-all hover:-translate-y-0.5 hover:shadow-lg">
              <CardContent className="flex h-full flex-col gap-3 p-6">
                <span
                  className={`flex h-12 w-12 items-center justify-center rounded-2xl ${
                    tone === "primary"
                      ? "bg-primary/15 text-primary"
                      : "bg-accent/30 text-accent-foreground"
                  }`}
                >
                  <Icon className="h-6 w-6" />
                </span>
                <h3 className="font-display text-lg font-bold">{title}</h3>
                <p className="text-sm text-muted-foreground">{desc}</p>
                <span className="mt-auto pt-2 text-sm font-bold text-primary group-hover:underline">
                  Open →
                </span>
              </CardContent>
            </Card>
          </button>
        ))}
      </section>

      {/* trust strip */}
      <section className="grid gap-4 sm:grid-cols-3">
        {[
          {
            icon: ShieldCheck,
            title: "Private by design",
            desc: "Face data is computed on-device. Only the teacher can see the student list.",
          },
          {
            icon: ScanFace,
            title: "Contactless check-in",
            desc: "A quick face scan at the door marks the student present with a timestamp.",
          },
          {
            icon: Users,
            title: "Family access",
            desc: "Guardians sign in to see only their own child's profile and history.",
          },
        ].map(({ icon: Icon, title, desc }) => (
          <div
            key={title}
            className="flex items-start gap-3 rounded-2xl border border-border bg-card p-5"
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Icon className="h-5 w-5" />
            </span>
            <div>
              <h4 className="font-bold">{title}</h4>
              <p className="mt-0.5 text-sm text-muted-foreground">{desc}</p>
            </div>
          </div>
        ))}
      </section>
    </div>
  );
}
