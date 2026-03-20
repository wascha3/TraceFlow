import { create } from "zustand";

export type LogLevel = "info" | "success" | "warn" | "error" | "trace" | "debug";

export interface LogEntry {
  id: string;
  level: LogLevel;
  message: string;
  detail?: string;
  timestamp: number;
}

interface ConsoleStore {
  logs: LogEntry[];
  open: boolean;
  log: (level: LogLevel, message: string, detail?: string) => void;
  clear: () => void;
  toggle: () => void;
  setOpen: (v: boolean) => void;
}

export const useConsoleStore = create<ConsoleStore>((set) => ({
  logs: [],
  open: false,

  log: (level, message, detail) =>
    set((s) => ({
      logs: [
        { id: crypto.randomUUID(), level, message, detail, timestamp: Date.now() },
        ...s.logs,
      ].slice(0, 500),
    })),

  clear: () => set({ logs: [] }),
  toggle: () => set((s) => ({ open: !s.open })),
  setOpen: (open) => set({ open }),
}));
