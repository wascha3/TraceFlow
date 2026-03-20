import { create } from "zustand";
import {
  getSavedWorkspace,
  saveWorkspacePath,
  pickWorkspaceFolder,
  loadWorkspace,
} from "../services/workspaceService";
import { useRequestStore } from "./requestStore";
import { useConsoleStore } from "./consoleStore";

const RECENTS_KEY = "traceflow:recents";
const MAX_RECENTS = 8;

function loadRecents(): string[] {
  try { return JSON.parse(localStorage.getItem(RECENTS_KEY) ?? "[]"); } catch { return []; }
}

function pushRecent(path: string) {
  const list = [path, ...loadRecents().filter((p) => p !== path)].slice(0, MAX_RECENTS);
  localStorage.setItem(RECENTS_KEY, JSON.stringify(list));
}

interface WorkspaceStore {
  path: string | null;
  recents: string[];
  loading: boolean;
  ready: boolean;

  init: () => Promise<void>;
  openWorkspace: () => Promise<void>;
  newWorkspace: () => Promise<void>;
  setPath: (path: string) => Promise<void>;
}

export const useWorkspaceStore = create<WorkspaceStore>((set, get) => ({
  path: null,
  recents: loadRecents(),
  loading: false,
  ready: false,

  init: async () => {
    const saved = getSavedWorkspace();
    if (saved) {
      await get().setPath(saved);
    } else {
      set({ ready: true });
    }
  },

  openWorkspace: async () => {
    const folder = await pickWorkspaceFolder();
    if (!folder) return;
    await get().setPath(folder);
  },

  newWorkspace: async () => {
    const folder = await pickWorkspaceFolder();
    if (!folder) return;
    // Start fresh — clear collections, don't copy samples
    useRequestStore.setState({ collections: [] });
    await get().setPath(folder);
  },

  setPath: async (path: string) => {
    set({ loading: true });
    const { log } = useConsoleStore.getState();
    try {
      saveWorkspacePath(path);
      pushRecent(path);
      const collections = await loadWorkspace(path);
      if (collections.length > 0) {
        useRequestStore.setState({ collections });
        log("info", `Workspace loaded: ${path} · ${collections.length} collections`);
      } else {
        useRequestStore.setState({ collections: [] });
        log("info", `Workspace set: ${path} (empty)`);
      }
      set({ path, recents: loadRecents(), loading: false, ready: true });
    } catch (e) {
      log("error", `Failed to load workspace: ${path}`, String(e));
      set({ loading: false, ready: true });
    }
  },
}));
