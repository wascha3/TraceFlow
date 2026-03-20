import { create } from "zustand";
import { Collection, Request, ResponseData } from "../types";
import { saveRequest, deleteRequestFile, createCollectionDir, deleteCollectionDir } from "../services/workspaceService";

function getWorkspacePath(): string | null {
  try {
    return localStorage.getItem("traceflow:workspace");
  } catch {
    return null;
  }
}

const defaultRequest = (): Request => ({
  id: crypto.randomUUID(),
  name: "New Request",
  method: "GET",
  url: "",
  headers: [{ key: "", value: "", enabled: true }],
  params: [{ key: "", value: "", enabled: true }],
  body: { type: "none", content: "" },
  auth: { type: "none" },
  scripts: { pre: "", post: "" },
});

interface RequestStore {
  collections: Collection[];
  activeRequest: Request;
  response: ResponseData | null;
  loading: boolean;
  isDirty: boolean;

  setActiveRequest: (req: Request) => void;
  updateActiveRequest: (patch: Partial<Request>) => void;
  markSaved: () => void;
  setResponse: (res: ResponseData | null) => void;
  setLoading: (v: boolean) => void;
  addCollection: (name: string) => void;
  addLoadedCollection: (collection: Collection) => void;
  deleteCollection: (collectionId: string) => void;
  addRequest: (collectionId: string) => void;
  deleteRequest: (collectionId: string, requestId: string) => void;
  updateRequestInCollection: (collectionId: string, req: Request) => void;
}

export const useRequestStore = create<RequestStore>((set) => ({
  collections: [],
  activeRequest: defaultRequest(),
  response: null,
  loading: false,
  isDirty: false,

  setActiveRequest: (req) => set({ activeRequest: { ...req }, isDirty: false }),

  updateActiveRequest: (patch) =>
    set((s) => ({ activeRequest: { ...s.activeRequest, ...patch }, isDirty: true })),

  markSaved: () => set({ isDirty: false }),

  setResponse: (response) => set({ response }),
  setLoading: (loading) => set({ loading }),

  addCollection: (name) => {
    const ws = getWorkspacePath();
    if (ws) createCollectionDir(ws, name).catch(console.error);
    set((s) => ({
      collections: [...s.collections, { id: crypto.randomUUID(), name, requests: [] }],
    }));
  },

  addLoadedCollection: (collection) =>
    set((s) => ({ collections: [...s.collections, collection] })),

  deleteCollection: (collectionId) => {
    const ws = getWorkspacePath();
    set((s) => {
      const col = s.collections.find((c) => c.id === collectionId);
      if (ws && col) deleteCollectionDir(ws, col.name).catch(console.error);
      return { collections: s.collections.filter((c) => c.id !== collectionId) };
    });
  },

  addRequest: (collectionId) => {
    const req = defaultRequest();
    set((s) => {
      const col = s.collections.find((c) => c.id === collectionId);
      const ws = getWorkspacePath();
      if (ws && col) saveRequest(ws, col.name, req).catch(console.error);
      return {
        collections: s.collections.map((c) =>
          c.id === collectionId ? { ...c, requests: [...c.requests, req] } : c
        ),
        activeRequest: req,
        isDirty: false,
      };
    });
  },

  deleteRequest: (collectionId, requestId) =>
    set((s) => {
      const col = s.collections.find((c) => c.id === collectionId);
      const ws = getWorkspacePath();
      if (ws && col) deleteRequestFile(ws, col.name, requestId).catch(console.error);
      return {
        collections: s.collections.map((c) =>
          c.id === collectionId
            ? { ...c, requests: c.requests.filter((r) => r.id !== requestId) }
            : c
        ),
      };
    }),

  updateRequestInCollection: (collectionId, req) =>
    set((s) => {
      const col = s.collections.find((c) => c.id === collectionId);
      const ws = getWorkspacePath();
      if (ws && col) saveRequest(ws, col.name, req).catch(console.error);
      return {
        collections: s.collections.map((c) =>
          c.id === collectionId
            ? { ...c, requests: c.requests.map((r) => (r.id === req.id ? req : r)) }
            : c
        ),
        isDirty: false,
      };
    }),
}));
