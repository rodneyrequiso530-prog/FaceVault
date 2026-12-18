import { createContext, useContext } from "react";
import type { Admin, Session } from "@/lib/types";

export type View =
  | "home"
  | "register"
  | "checkin"
  | "checkout"
  | "kiosk"
  | "admin"
  | "student"
  | "teachers"
  | "settings";

export interface AppContextValue {
  view: View;
  navigate: (v: View) => void;
  session: Session;
  setSession: (s: Session) => void;
  admin: Admin | null;
  refreshAdmin: () => void;
  hydrated: boolean;
}

export const AppContext = createContext<AppContextValue | null>(null);

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used within NurseryGuardApp");
  return ctx;
}
