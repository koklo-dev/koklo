import type { Me } from "@koklo/contract";
import { createContext, useContext } from "react";

/** What the web app's own windows need from the desktop around them. */
export interface DesktopContextValue {
  readonly projectId: string | undefined;
  readonly me: Me;
  readonly canManage: boolean;
  openProject(id: string): void;
}

export const DesktopContext = createContext<DesktopContextValue | null>(null);

export function useDesktop(): DesktopContextValue {
  const value = useContext(DesktopContext);
  if (!value) throw new Error("useDesktop must be used inside the desktop.");
  return value;
}
