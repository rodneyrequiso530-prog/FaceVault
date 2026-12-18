import type { OverlayTone } from "@/components/camera-view";
import type { CapacityOutcome } from "@/lib/room-capacity";
import type { Student } from "@/lib/types";

/*
 * Shared types and timings for the kiosk scanner. Kept in their own module so
 * the scanner component stays focused on the camera loop and the result cards.
 */

export interface LiveFace {
  tone: OverlayTone;
  box: { x: number; y: number; width: number; height: number };
  label: string;
}

export type ScanResult =
  | {
      kind: "checkedIn";
      student: Student;
      photo: string;
      at: string;
      outcome: CapacityOutcome | null;
    }
  | { kind: "alreadyIn"; student: Student; at: string }
  | {
      kind: "verifyPickup";
      student: Student;
      photo: string;
      at: string;
      recordId: string;
      remoteId: number | null;
    }
  | { kind: "checkedOut"; student: Student; photo: string; at: string; pickedUpBy: string | null }
  | { kind: "blocked"; student: Student }
  | { kind: "notCheckedIn"; student: Student }
  | { kind: "alreadyOut"; student: Student }
  | { kind: "unknown" }
  | { kind: "unavailable" }
  | null;

export const RESUME_CHECKIN_MS = 3000;
export const RESUME_MESSAGE_MS = 3000;
export const RESUME_PICKUP_MS = 8000;
export const SCAN_TICK_MS = 600;
export const CAMERA_RETRY_MS = 2500;

export function fmtTime(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export const toneColor: Record<OverlayTone, string> = {
  match: "var(--color-success)",
  unknown: "var(--color-destructive)",
  neutral: "var(--color-primary)",
};
