import type { Admin } from "./types";
import { loadAdmin, saveAdmin } from "./db";

export const DEFAULT_CUTOFF = "09:00";
export const DEFAULT_RETENTION_DAYS = 30;
export const DEFAULT_KIOSK_PIN = "1234";
export const DEFAULT_INVITE_CODE = "SPROUTS-2026";

export interface Settings {
  checkInCutoff: string;
  photoRetentionDays: number;
  kioskPin: string;
  inviteCode: string;
}

export function loadSettings(): Settings {
  const a = loadAdmin();
  return {
    checkInCutoff: a?.checkInCutoff ?? DEFAULT_CUTOFF,
    photoRetentionDays: a?.photoRetentionDays ?? DEFAULT_RETENTION_DAYS,
    kioskPin: a?.kioskPin ?? DEFAULT_KIOSK_PIN,
    inviteCode: a?.inviteCode ?? DEFAULT_INVITE_CODE,
  };
}

export function saveSettings(s: Partial<Settings>): void {
  const a = loadAdmin();
  if (!a) return;
  saveAdmin({
    ...a,
    checkInCutoff: s.checkInCutoff ?? a.checkInCutoff,
    photoRetentionDays: s.photoRetentionDays ?? a.photoRetentionDays,
    kioskPin: s.kioskPin ?? a.kioskPin,
    inviteCode: s.inviteCode ?? a.inviteCode,
  });
}

export function makeAdmin(email: string, passwordHash: string, schoolName: string): Admin {
  return {
    email,
    passwordHash,
    schoolName,
    setupComplete: true,
    createdAt: new Date().toISOString(),
    checkInCutoff: DEFAULT_CUTOFF,
    photoRetentionDays: DEFAULT_RETENTION_DAYS,
    kioskPin: DEFAULT_KIOSK_PIN,
    inviteCode: DEFAULT_INVITE_CODE,
  };
}
