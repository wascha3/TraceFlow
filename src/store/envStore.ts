import { create } from "zustand";
import { Environment, EnvVariable } from "../types";

interface EnvStore {
  environments: Environment[];
  activeEnvId: string | null;

  addEnvironment: (name: string) => void;
  deleteEnvironment: (id: string) => void;
  setActiveEnv: (id: string | null) => void;
  updateVariable: (envId: string, variables: EnvVariable[]) => void;
  renameEnvironment: (id: string, name: string) => void;

  // Resolve a string replacing {{varName}} with active env values
  resolve: (str: string) => string;
}

export const useEnvStore = create<EnvStore>((set, get) => ({
  environments: [],
  activeEnvId: null,

  addEnvironment: (name) =>
    set((s) => ({
      environments: [
        ...s.environments,
        { id: crypto.randomUUID(), name, variables: [] },
      ],
    })),

  deleteEnvironment: (id) =>
    set((s) => ({
      environments: s.environments.filter((e) => e.id !== id),
      activeEnvId: s.activeEnvId === id ? null : s.activeEnvId,
    })),

  setActiveEnv: (id) => set({ activeEnvId: id }),

  updateVariable: (envId, variables) =>
    set((s) => ({
      environments: s.environments.map((e) =>
        e.id === envId ? { ...e, variables } : e
      ),
    })),

  renameEnvironment: (id, name) =>
    set((s) => ({
      environments: s.environments.map((e) =>
        e.id === id ? { ...e, name } : e
      ),
    })),

  resolve: (str: string) => {
    const { environments, activeEnvId } = get();
    if (!activeEnvId) return str;
    const env = environments.find((e) => e.id === activeEnvId);
    if (!env) return str;
    return str.replace(/\{\{(\w+)\}\}/g, (_, key) => {
      const v = env.variables.find((v) => v.enabled && v.key === key);
      return v ? v.value : `{{${key}}}`;
    });
  },
}));
