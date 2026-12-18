import { useEffect, useState } from "react";
import { useApp } from "@/components/app-context";
import { loadSettings } from "@/lib/settings";
import { getKioskClass, setKioskRoomId, loadClasses } from "@/lib/classes";
import { loadCapacityAlerts, recomputeCapacityAlerts } from "@/lib/room-capacity";
import { CapacityBanner } from "@/components/capacity-parts";
import { KioskScanner } from "@/components/kiosk-scanner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { LogIn, LogOut, Lock, ShieldCheck, AlertTriangle, DoorOpen, Camera } from "lucide-react";

type ScanMode = "checkin" | "checkout";
type KioskScreen = "menu" | "scan";

const LAST_MODE_KEY = "nurseryguard.kiosk.lastMode";

function loadLastMode(): ScanMode {
  if (typeof window === "undefined") return "checkin";
  return window.localStorage.getItem(LAST_MODE_KEY) === "checkout" ? "checkout" : "checkin";
}

function saveLastMode(mode: ScanMode): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(LAST_MODE_KEY, mode);
}

export function KioskMode() {
  const { navigate } = useApp();
  const [screen, setScreen] = useState<KioskScreen>("menu");
  const [scanMode, setScanMode] = useState<ScanMode>(loadLastMode);
  const [pinOpen, setPinOpen] = useState(false);
  const [pin, setPin] = useState("");
  const [pinError, setPinError] = useState(false);
  const [capTick, setCapTick] = useState(0);

  // Keep capacity alerts fresh while the kiosk is running.
  useEffect(() => {
    const id = window.setInterval(() => {
      recomputeCapacityAlerts();
      setCapTick((t) => t + 1);
    }, 4000);
    return () => window.clearInterval(id);
  }, []);

  // Block the browser back button from leaving kiosk. Push a history entry on
  // mount and re-push it whenever popstate fires, so Back stays inside kiosk.
  useEffect(() => {
    if (typeof window === "undefined") return;
    window.history.pushState({ kiosk: true }, "");
    const onPop = () => {
      window.history.pushState({ kiosk: true }, "");
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const kioskClassName = getKioskClass()?.name ?? null;
  const capacityAlerts = loadCapacityAlerts();
  const activeAlerts = capacityAlerts.filter((a) => !a.resolved);
  const overAlerts = activeAlerts.filter((a) => a.kind === "over");
  const fullAlerts = activeAlerts.filter((a) => a.kind === "full");
  void capTick; // re-render trigger

  function enterScan(mode: ScanMode) {
    setScanMode(mode);
    saveLastMode(mode);
    setScreen("scan");
  }

  function switchMode(mode: ScanMode) {
    setScanMode(mode);
    saveLastMode(mode);
  }

  function tryExit() {
    setPin("");
    setPinError(false);
    setPinOpen(true);
  }

  function confirmExit() {
    const settings = loadSettings();
    if (pin === settings.kioskPin) {
      setPinOpen(false);
      navigate("home");
    } else {
      setPinError(true);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-background">
      {/* minimal kiosk header — no top menu, no links to other pages */}
      <div className="flex items-center justify-between px-4 py-3 sm:px-6 sm:py-4">
        <div className="flex items-center gap-2.5">
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-primary text-primary-foreground">
            <ShieldCheck className="h-5 w-5" />
          </span>
          <div className="leading-tight">
            <span className="font-display text-xl font-bold">Nursery-Guard</span>
            {kioskClassName && (
              <span className="flex items-center gap-1 text-xs font-semibold text-muted-foreground">
                <DoorOpen className="h-3 w-3" /> {kioskClassName} kiosk
              </span>
            )}
          </div>
        </div>
        <button
          onClick={tryExit}
          className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3.5 py-2 text-sm font-semibold text-muted-foreground"
        >
          <Lock className="h-4 w-4" /> Exit
        </button>
      </div>

      {screen === "menu" ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-8 px-6">
          <h1 className="text-center font-display text-3xl font-bold sm:text-4xl">
            Tap to check in or check out
          </h1>
          <div className="grid w-full max-w-2xl gap-6 sm:grid-cols-2">
            <button
              onClick={() => enterScan("checkin")}
              className="flex flex-col items-center justify-center gap-4 rounded-3xl bg-primary p-10 text-primary-foreground shadow-lg transition-shadow hover:shadow-xl"
            >
              <LogIn className="h-16 w-16" />
              <span className="font-display text-2xl font-bold">Check-In</span>
            </button>
            <button
              onClick={() => enterScan("checkout")}
              className="flex flex-col items-center justify-center gap-4 rounded-3xl bg-accent p-10 text-accent-foreground shadow-lg transition-shadow hover:shadow-xl"
            >
              <LogOut className="h-16 w-16" />
              <span className="font-display text-2xl font-bold">Check-Out</span>
            </button>
          </div>
          <p className="text-sm text-muted-foreground">
            The camera stays on and returns to scanning after each child.
          </p>
          <div className="flex flex-col items-center gap-2">
            <label
              htmlFor="kiosk-room"
              className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-muted-foreground"
            >
              <DoorOpen className="h-3.5 w-3.5" /> This kiosk is at
            </label>
            <select
              id="kiosk-room"
              value={getKioskClass()?.id ?? ""}
              onChange={(e) => {
                setKioskRoomId(e.target.value || null);
                setCapTick((t) => t + 1);
              }}
              className="h-11 w-full max-w-xs rounded-xl border border-input bg-input px-4 text-sm font-semibold text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option value="">Front desk (no specific room)</option>
              {loadClasses().map((c) => (
                <option key={c.id} value={c.id}>
                  {c.roomName} — {c.name}
                </option>
              ))}
            </select>
            <p className="max-w-xs text-center text-xs text-muted-foreground">
              Children from other classes checking in here will alert the teacher.
            </p>
          </div>
          <p className="flex max-w-md items-center justify-center gap-1.5 text-center text-xs leading-snug text-muted-foreground">
            <Camera className="h-3 w-3 shrink-0" />
            For classroom safety, this camera saves a photo of anyone it doesn't recognize. Only the
            teacher can see it.
          </p>
        </div>
      ) : (
        <div className="flex flex-1 flex-col px-4 pb-6 sm:px-6">
          {/* big Check-In / Check-Out switch — change mode without leaving kiosk */}
          <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex rounded-full border border-border bg-card p-1 shadow-sm">
                <button
                  onClick={() => switchMode("checkin")}
                  className={`inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-bold transition-colors ${
                    scanMode === "checkin"
                      ? "bg-primary text-primary-foreground shadow"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <LogIn className="h-4 w-4" /> Check-In
                </button>
                <button
                  onClick={() => switchMode("checkout")}
                  className={`inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-bold transition-colors ${
                    scanMode === "checkout"
                      ? "bg-accent text-accent-foreground shadow"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <LogOut className="h-4 w-4" /> Check-Out
                </button>
              </div>
              <Button variant="outline" onClick={() => setScreen("menu")} className="gap-2">
                Menu
              </Button>
            </div>

            <div>
              <CapacityBanner overAlerts={overAlerts} fullAlerts={fullAlerts} />
            </div>

            <KioskScanner mode={scanMode} kioskClassName={kioskClassName} />
          </div>
        </div>
      )}

      <Dialog open={pinOpen} onOpenChange={(o) => !o && setPinOpen(false)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 font-display">
              <Lock className="h-5 w-5 text-primary" /> Teacher PIN required
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Enter the teacher PIN to exit kiosk mode.
            </p>
            <input
              type="password"
              inputMode="numeric"
              value={pin}
              onChange={(e) => {
                setPin(e.target.value);
                setPinError(false);
              }}
              onKeyDown={(e) => e.key === "Enter" && confirmExit()}
              placeholder="••••"
              autoFocus
              className="h-12 w-full rounded-lg border border-input bg-input px-3 text-center text-2xl tracking-[0.5em] outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
            {pinError && (
              <div className="flex items-center gap-2 text-sm text-destructive">
                <AlertTriangle className="h-4 w-4" /> Incorrect PIN.
              </div>
            )}
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setPinOpen(false)} className="flex-1">
                Cancel
              </Button>
              <Button onClick={confirmExit} className="flex-1 gap-2">
                <Lock className="h-4 w-4" /> Exit kiosk
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
