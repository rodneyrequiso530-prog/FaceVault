import { useState } from "react";
import { useApp } from "@/components/app-context";
import {
  loadAdmin,
  saveAdmin,
  hashPassword,
  verifyPassword,
  saveSession,
  createReset,
  consumeReset,
  getTeacherByEmail,
} from "@/lib/db";
import { makeAdmin, loadSettings } from "@/lib/settings";
import {
  getGuardianByEmail,
  upsertGuardianForStudent,
  getStudentsForGuardian,
} from "@/lib/guardians";
import { createTeacher } from "@/lib/teachers";
import type { Admin } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import {
  ShieldCheck,
  GraduationCap,
  Loader2,
  AlertTriangle,
  Users,
  MailQuestion,
  UserPlus,
  KeyRound,
} from "lucide-react";

type Mode = "setup" | "login";

export function AuthForm({
  mode,
  role,
  onDone,
}: {
  mode: Mode;
  role: "admin" | "student";
  onDone: () => void;
}) {
  const { setSession, refreshAdmin } = useApp();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [schoolName, setSchoolName] = useState("Little Sprouts Nursery School");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [forgot, setForgot] = useState(false);
  const [resetSent, setResetSent] = useState(false);
  const [resetToken, setResetToken] = useState<string | null>(null);
  const [showCreateTeacher, setShowCreateTeacher] = useState(false);

  // Create-teacher form fields
  const [tName, setTName] = useState("");
  const [tEmail, setTEmail] = useState("");
  const [tPassword, setTPassword] = useState("");
  const [tConfirm, setTConfirm] = useState("");
  const [tInvite, setTInvite] = useState("");

  // Password reset (consume) fields
  const [newPassword, setNewPassword] = useState("");
  const [resetDone, setResetDone] = useState(false);

  async function handleSetup(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!email.trim() || !password) {
      setError("Email and password are required.");
      return;
    }
    if (password.length < 6) {
      setError("Choose a password of at least 6 characters.");
      return;
    }
    setBusy(true);
    try {
      const hash = await hashPassword(password);
      const admin: Admin = makeAdmin(
        email.trim(),
        hash,
        schoolName.trim() || "Little Sprouts Nursery School",
      );
      saveAdmin(admin);
      refreshAdmin();
      const teacher = await createTeacher("Head Admin", email.trim(), password, "head", []);
      saveSession({ role: "admin", teacherId: teacher.id, teacherRole: "head" });
      setSession({ role: "admin", teacherId: teacher.id, teacherRole: "head" });
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Setup failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!email.trim() || !password) {
      setError("Enter your email and password.");
      return;
    }
    setBusy(true);
    try {
      if (role === "admin") {
        const admin = loadAdmin();
        if (!admin || !admin.setupComplete) {
          setError("No teacher account exists yet. Please run setup first.");
          return;
        }
        // Head admin signs in against the admin record...
        if (admin.email.toLowerCase() === email.trim().toLowerCase()) {
          const ok = await verifyPassword(password, admin.passwordHash);
          if (!ok) {
            setError("Incorrect email or password.");
            return;
          }
          const teacher = getTeacherByEmail(email.trim());
          const tid = teacher?.id ?? "head";
          const tRole = teacher?.role ?? "head";
          saveSession({ role: "admin", teacherId: tid, teacherRole: tRole });
          setSession({ role: "admin", teacherId: tid, teacherRole: tRole });
          onDone();
          return;
        }
        // ...otherwise it's a non-head teacher account.
        const teacher = getTeacherByEmail(email.trim());
        if (!teacher) {
          setError("Incorrect email or password.");
          return;
        }
        const ok = await verifyPassword(password, teacher.passwordHash);
        if (!ok) {
          setError("Incorrect email or password.");
          return;
        }
        saveSession({ role: "admin", teacherId: teacher.id, teacherRole: teacher.role });
        setSession({ role: "admin", teacherId: teacher.id, teacherRole: teacher.role });
        onDone();
      } else {
        const guardian = getGuardianByEmail(email.trim());
        if (!guardian) {
          setError("No guardian account found with that email.");
          return;
        }
        const ok = await verifyPassword(password, guardian.passwordHash);
        if (!ok) {
          setError("Incorrect email or password.");
          return;
        }
        const children = getStudentsForGuardian(guardian.id);
        if (children.length === 0) {
          setError("No children are linked to this guardian account.");
          return;
        }
        saveSession({ role: "student", guardianId: guardian.id, studentId: children[0]!.id });
        setSession({ role: "student", guardianId: guardian.id, studentId: children[0]!.id });
        onDone();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleForgot(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!email.trim()) {
      setError("Enter your email to send a reset link.");
      return;
    }
    setBusy(true);
    try {
      let found = false;
      if (role === "admin") {
        const admin = loadAdmin();
        found =
          (!!admin && admin.email.toLowerCase() === email.trim().toLowerCase()) ||
          !!getTeacherByEmail(email.trim());
      } else {
        found = !!getGuardianByEmail(email.trim());
      }
      if (!found) {
        // Don't reveal whether the email exists — just show a success message.
        setResetSent(true);
        return;
      }
      const reset = createReset(email.trim(), role === "admin" ? "admin" : "guardian");
      // Demo: email is not connected, so surface the link on screen.
      // eslint-disable-next-line no-console
      console.info(
        `[Nursery-Guard] Password reset link for ${email}: /reset?token=${reset.token} (expires in 1 hour)`,
      );
      setResetToken(reset.token);
      setResetSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send reset link.");
    } finally {
      setBusy(false);
    }
  }

  async function handleResetPassword(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!resetToken) {
      setError("No reset link is available. Request a new one.");
      return;
    }
    if (newPassword.length < 6) {
      setError("Choose a password of at least 6 characters.");
      return;
    }
    setBusy(true);
    try {
      const reset = consumeReset(resetToken);
      if (!reset) {
        setError("This reset link is invalid or has expired. Please request a new one.");
        return;
      }
      const hash = await hashPassword(newPassword);
      if (reset.role === "admin") {
        // Head admin password lives on the Admin record.
        const admin = loadAdmin();
        if (admin && admin.email.toLowerCase() === reset.email) {
          saveAdmin({ ...admin, passwordHash: hash });
          refreshAdmin();
        }
        // Also update the matching teacher record if one exists.
        const teacher = getTeacherByEmail(reset.email);
        if (teacher) {
          const { updateTeacher } = await import("@/lib/db");
          updateTeacher({ ...teacher, passwordHash: hash });
        }
      } else {
        const { loadGuardians, saveGuardians } = await import("@/lib/db");
        const guards = loadGuardians();
        const next = guards.map((g) =>
          g.email.trim().toLowerCase() === reset.email.toLowerCase()
            ? { ...g, passwordHash: hash }
            : g,
        );
        saveGuardians(next);
      }
      setResetDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not reset password.");
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateTeacher(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!tName.trim() || !tEmail.trim() || !tPassword) {
      setError("Name, email and password are required.");
      return;
    }
    if (tPassword.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }
    if (tPassword !== tConfirm) {
      setError("Passwords do not match.");
      return;
    }
    if (!tInvite.trim()) {
      setError("The school invite code is required.");
      return;
    }
    const settings = loadSettings();
    if (tInvite.trim().toLowerCase() !== settings.inviteCode.trim().toLowerCase()) {
      setError("That invite code is not valid. Please ask the Head Admin for the school code.");
      return;
    }
    setBusy(true);
    try {
      if (getTeacherByEmail(tEmail.trim())) {
        setError("An account with this email already exists.");
        return;
      }
      await createTeacher(tName.trim(), tEmail.trim(), tPassword, "teacher", []);
      // New teachers start with no assigned class until the Head Admin assigns one.
      setShowCreateTeacher(false);
      setTName("");
      setTEmail("");
      setTPassword("");
      setTConfirm("");
      setTInvite("");
      setError(null);
      // Pre-fill the sign-in form so they can log straight in.
      setEmail(tEmail.trim());
      setPassword("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create teacher account.");
    } finally {
      setBusy(false);
    }
  }

  /* ---------------- Forgot password ---------------- */

  if (forgot) {
    return (
      <Card className="mx-auto max-w-md">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 font-display">
            <MailQuestion className="h-5 w-5 text-primary" /> Reset password
          </CardTitle>
          <CardDescription>
            {role === "admin"
              ? "Enter your teacher email to receive a reset link."
              : "Enter your guardian email to receive a reset link."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {resetDone ? (
            <div className="space-y-4 text-center">
              <p className="text-sm font-semibold text-success">
                Your password has been reset. You can now sign in with your new password.
              </p>
              <Button
                variant="outline"
                onClick={() => {
                  setForgot(false);
                  setResetSent(false);
                  setResetDone(false);
                  setResetToken(null);
                  setNewPassword("");
                }}
                className="w-full"
              >
                Back to sign in
              </Button>
            </div>
          ) : resetSent ? (
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">
                If an account exists for <strong>{email.trim()}</strong>, a reset link has been sent
                to that email. The link expires in 1 hour.
              </p>
              {resetToken && (
                <div className="rounded-lg border border-warning/50 bg-warning/10 p-3 text-sm">
                  <p className="font-bold text-warning-foreground">Demo: email is not connected</p>
                  <p className="mt-1 text-muted-foreground">
                    Since email sending isn't set up yet, here is your reset link. (When Cloud and
                    email are connected, this will only be sent by email.)
                  </p>
                  <code className="mt-2 block break-all rounded bg-card p-2 font-mono text-xs text-foreground">
                    /reset?token={resetToken}
                  </code>
                  <Button
                    type="button"
                    size="sm"
                    className="mt-3 w-full gap-2"
                    onClick={() => {
                      setResetSent(false);
                      setNewPassword("");
                    }}
                  >
                    <KeyRound className="h-4 w-4" /> Use this link to reset
                  </Button>
                </div>
              )}
              <Button
                variant="outline"
                onClick={() => {
                  setForgot(false);
                  setResetSent(false);
                  setResetToken(null);
                }}
                className="w-full"
              >
                Back to sign in
              </Button>
            </div>
          ) : (
            <form onSubmit={handleForgot} className="space-y-4">
              <div className="grid gap-1.5">
                <Label htmlFor="rsemail">Email</Label>
                <Input
                  id="rsemail"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={role === "admin" ? "you@school.edu" : "you@example.com"}
                  autoComplete="email"
                />
              </div>
              {error && (
                <div className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2.5 text-sm text-destructive">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  type="button"
                  onClick={() => setForgot(false)}
                  className="flex-1"
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={busy} className="flex-1 gap-2">
                  {busy ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <MailQuestion className="h-4 w-4" />
                  )}
                  Send reset link
                </Button>
              </div>
            </form>
          )}

          {/* Reset password form (after using the demo link) */}
          {forgot && resetSent && resetToken && !resetDone && (
            <form
              onSubmit={handleResetPassword}
              className="mt-6 space-y-4 border-t border-border pt-4"
            >
              <div className="grid gap-1.5">
                <Label htmlFor="newpw">New password</Label>
                <Input
                  id="newpw"
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="At least 6 characters"
                  autoComplete="new-password"
                />
              </div>
              {error && (
                <div className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2.5 text-sm text-destructive">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}
              <Button type="submit" disabled={busy} className="w-full gap-2">
                {busy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <KeyRound className="h-4 w-4" />
                )}
                Set new password
              </Button>
            </form>
          )}
        </CardContent>
      </Card>
    );
  }

  /* ---------------- Create teacher account ---------------- */

  if (showCreateTeacher) {
    const admin = loadAdmin();
    // If no Head Admin exists yet, fall back to first-time setup.
    if (!admin || !admin.setupComplete) {
      return (
        <AuthForm
          mode="setup"
          role="admin"
          onDone={() => {
            setShowCreateTeacher(false);
            onDone();
          }}
        />
      );
    }
    return (
      <Card className="mx-auto max-w-md">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 font-display">
            <UserPlus className="h-5 w-5 text-primary" /> Create teacher account
          </CardTitle>
          <CardDescription>
            New teachers start with no assigned class. The Head Admin can assign classes after your
            account is created.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreateTeacher} className="space-y-4">
            <div className="grid gap-1.5">
              <Label htmlFor="tname">Your name</Label>
              <Input
                id="tname"
                value={tName}
                onChange={(e) => setTName(e.target.value)}
                placeholder="Ms. Jane Doe"
                autoComplete="name"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="temail">Email</Label>
              <Input
                id="temail"
                type="email"
                value={tEmail}
                onChange={(e) => setTEmail(e.target.value)}
                placeholder="you@school.edu"
                autoComplete="email"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="tpw">Password</Label>
              <Input
                id="tpw"
                type="password"
                value={tPassword}
                onChange={(e) => setTPassword(e.target.value)}
                placeholder="At least 6 characters"
                autoComplete="new-password"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="tconfirm">Confirm password</Label>
              <Input
                id="tconfirm"
                type="password"
                value={tConfirm}
                onChange={(e) => setTConfirm(e.target.value)}
                placeholder="Re-enter your password"
                autoComplete="new-password"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="tinvite">School invite code</Label>
              <Input
                id="tinvite"
                value={tInvite}
                onChange={(e) => setTInvite(e.target.value)}
                placeholder="Ask your Head Admin for the code"
                className="font-mono"
              />
              <p className="text-xs text-muted-foreground">
                The Head Admin sets this code in Settings.
              </p>
            </div>
            {error && (
              <div className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2.5 text-sm text-destructive">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}
            <div className="flex gap-2">
              <Button
                variant="outline"
                type="button"
                onClick={() => setShowCreateTeacher(false)}
                className="flex-1"
              >
                Cancel
              </Button>
              <Button type="submit" disabled={busy} className="flex-1 gap-2">
                {busy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <ShieldCheck className="h-4 w-4" />
                )}
                Create account
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    );
  }

  /* ---------------- Setup / login ---------------- */

  const isSetup = mode === "setup";

  return (
    <Card className="mx-auto max-w-md">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 font-display">
          {role === "admin" ? (
            <GraduationCap className="h-5 w-5 text-primary" />
          ) : (
            <Users className="h-5 w-5 text-accent-foreground" />
          )}
          {isSetup ? "Teacher setup" : role === "admin" ? "Teacher sign in" : "Guardian sign in"}
        </CardTitle>
        <CardDescription>
          {isSetup
            ? "Create the first teacher admin account to start managing the school."
            : role === "admin"
              ? "Sign in to manage students, faces and attendance."
              : "Sign in to see your child's profile and check-in history."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={isSetup ? handleSetup : handleLogin} className="space-y-4">
          {isSetup && (
            <div className="grid gap-1.5">
              <Label htmlFor="school">School name</Label>
              <Input
                id="school"
                value={schoolName}
                onChange={(e) => setSchoolName(e.target.value)}
                placeholder="Little Sprouts Nursery School"
              />
            </div>
          )}
          <div className="grid gap-1.5">
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={role === "admin" ? "you@school.edu" : "you@example.com"}
              autoComplete="email"
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="pw">Password</Label>
            <Input
              id="pw"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter your password"
              autoComplete={isSetup ? "new-password" : "current-password"}
            />
          </div>

          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2.5 text-sm text-destructive">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <Button type="submit" disabled={busy} className="w-full gap-2" size="lg">
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <ShieldCheck className="h-4 w-4" />
            )}
            {isSetup ? "Create teacher account" : "Sign in"}
          </Button>

          {!isSetup && (
            <div className="space-y-2 text-center">
              <button
                type="button"
                onClick={() => {
                  setForgot(true);
                  setResetSent(false);
                  setResetToken(null);
                  setResetDone(false);
                  setError(null);
                }}
                className="block text-sm font-semibold text-primary hover:underline"
              >
                Forgot password?
              </button>
              {role === "admin" && (
                <button
                  type="button"
                  onClick={() => {
                    setShowCreateTeacher(true);
                    setError(null);
                  }}
                  className="block w-full text-sm font-semibold text-primary hover:underline"
                >
                  Create teacher account
                </button>
              )}
            </div>
          )}
        </form>
      </CardContent>
    </Card>
  );
}
