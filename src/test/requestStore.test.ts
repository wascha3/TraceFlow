import { describe, it, expect, beforeEach, vi } from "vitest";

// Mock Tauri workspace services before importing store
vi.mock("../services/workspaceService", () => ({
  saveRequest: vi.fn().mockResolvedValue(undefined),
  deleteRequestFile: vi.fn().mockResolvedValue(undefined),
  createCollectionDir: vi.fn().mockResolvedValue(undefined),
  deleteCollectionDir: vi.fn().mockResolvedValue(undefined),
}));

import { useRequestStore } from "../store/requestStore";

const DEFAULT_COLLECTION_NAME = "Test Collection";

function addCollection() {
  useRequestStore.getState().addCollection(DEFAULT_COLLECTION_NAME);
  return useRequestStore.getState().collections[0];
}

beforeEach(() => {
  // Reset to initial state
  useRequestStore.setState({
    collections: [],
    response: null,
    loading: false,
    isDirty: false,
  });
  localStorage.clear();
});

// ── Collections ────────────────────────────────────────────────────────────────

describe("requestStore - collections", () => {
  it("starts with empty collections", () => {
    expect(useRequestStore.getState().collections).toHaveLength(0);
  });

  it("addCollection creates a new collection", () => {
    addCollection();
    const { collections } = useRequestStore.getState();
    expect(collections).toHaveLength(1);
    expect(collections[0].name).toBe(DEFAULT_COLLECTION_NAME);
    expect(collections[0].requests).toHaveLength(0);
  });

  it("addCollection assigns unique id", () => {
    useRequestStore.getState().addCollection("A");
    useRequestStore.getState().addCollection("B");
    const [a, b] = useRequestStore.getState().collections;
    expect(a.id).not.toBe(b.id);
  });

  it("deleteCollection removes the correct collection", () => {
    const col = addCollection();
    useRequestStore.getState().addCollection("Another");
    useRequestStore.getState().deleteCollection(col.id);
    const { collections } = useRequestStore.getState();
    expect(collections).toHaveLength(1);
    expect(collections[0].name).toBe("Another");
  });

  it("addLoadedCollection appends a pre-built collection", () => {
    const col = { id: "loaded-id", name: "Loaded", requests: [] };
    useRequestStore.getState().addLoadedCollection(col);
    expect(useRequestStore.getState().collections[0].id).toBe("loaded-id");
  });
});

// ── Requests ───────────────────────────────────────────────────────────────────

describe("requestStore - requests", () => {
  it("addRequest creates a default request in collection", () => {
    const col = addCollection();
    useRequestStore.getState().addRequest(col.id);
    const reqs = useRequestStore.getState().collections[0].requests;
    expect(reqs).toHaveLength(1);
    expect(reqs[0].method).toBe("GET");
    expect(reqs[0].name).toBe("New Request");
  });

  it("addRequest sets the new request as activeRequest", () => {
    const col = addCollection();
    useRequestStore.getState().addRequest(col.id);
    const { activeRequest } = useRequestStore.getState();
    expect(activeRequest.id).toBe(useRequestStore.getState().collections[0].requests[0].id);
  });

  it("addRequest sets isDirty to false", () => {
    const col = addCollection();
    useRequestStore.getState().updateActiveRequest({ url: "https://changed.com" });
    useRequestStore.getState().addRequest(col.id);
    expect(useRequestStore.getState().isDirty).toBe(false);
  });

  it("deleteRequest removes the request from collection", () => {
    const col = addCollection();
    useRequestStore.getState().addRequest(col.id);
    const reqId = useRequestStore.getState().collections[0].requests[0].id;
    useRequestStore.getState().deleteRequest(col.id, reqId);
    expect(useRequestStore.getState().collections[0].requests).toHaveLength(0);
  });

  it("updateRequestInCollection updates a request", () => {
    const col = addCollection();
    useRequestStore.getState().addRequest(col.id);
    const req = useRequestStore.getState().collections[0].requests[0];
    const updated = { ...req, name: "Updated Name", url: "https://example.com" };
    useRequestStore.getState().updateRequestInCollection(col.id, updated);
    const found = useRequestStore.getState().collections[0].requests[0];
    expect(found.name).toBe("Updated Name");
    expect(found.url).toBe("https://example.com");
  });

  it("updateRequestInCollection sets isDirty to false", () => {
    const col = addCollection();
    useRequestStore.getState().addRequest(col.id);
    useRequestStore.getState().updateActiveRequest({ url: "https://changed.com" });
    expect(useRequestStore.getState().isDirty).toBe(true);
    const req = useRequestStore.getState().collections[0].requests[0];
    useRequestStore.getState().updateRequestInCollection(col.id, req);
    expect(useRequestStore.getState().isDirty).toBe(false);
  });
});

// ── isDirty tracking ───────────────────────────────────────────────────────────

describe("requestStore - isDirty", () => {
  it("starts as not dirty", () => {
    expect(useRequestStore.getState().isDirty).toBe(false);
  });

  it("updateActiveRequest sets isDirty to true", () => {
    useRequestStore.getState().updateActiveRequest({ url: "https://example.com" });
    expect(useRequestStore.getState().isDirty).toBe(true);
  });

  it("setActiveRequest resets isDirty to false", () => {
    useRequestStore.getState().updateActiveRequest({ url: "https://example.com" });
    expect(useRequestStore.getState().isDirty).toBe(true);
    useRequestStore.getState().setActiveRequest(useRequestStore.getState().activeRequest);
    expect(useRequestStore.getState().isDirty).toBe(false);
  });

  it("markSaved resets isDirty to false", () => {
    useRequestStore.getState().updateActiveRequest({ url: "https://example.com" });
    expect(useRequestStore.getState().isDirty).toBe(true);
    useRequestStore.getState().markSaved();
    expect(useRequestStore.getState().isDirty).toBe(false);
  });

  it("multiple updateActiveRequest calls keep isDirty true", () => {
    useRequestStore.getState().updateActiveRequest({ url: "https://a.com" });
    useRequestStore.getState().updateActiveRequest({ url: "https://b.com" });
    useRequestStore.getState().updateActiveRequest({ method: "POST" });
    expect(useRequestStore.getState().isDirty).toBe(true);
  });

  it("updateActiveRequest merges patch into activeRequest", () => {
    const before = useRequestStore.getState().activeRequest;
    useRequestStore.getState().updateActiveRequest({ url: "https://api.example.com", method: "POST" });
    const after = useRequestStore.getState().activeRequest;
    expect(after.url).toBe("https://api.example.com");
    expect(after.method).toBe("POST");
    expect(after.id).toBe(before.id);
  });
});

// ── Response / Loading ─────────────────────────────────────────────────────────

describe("requestStore - response & loading", () => {
  it("setResponse updates response", () => {
    const res = { status: 200, statusText: "OK", headers: {}, body: "{}", duration: 50, size: 10 };
    useRequestStore.getState().setResponse(res);
    expect(useRequestStore.getState().response?.status).toBe(200);
  });

  it("setResponse accepts null", () => {
    useRequestStore.getState().setResponse(null);
    expect(useRequestStore.getState().response).toBeNull();
  });

  it("setLoading toggles loading state", () => {
    expect(useRequestStore.getState().loading).toBe(false);
    useRequestStore.getState().setLoading(true);
    expect(useRequestStore.getState().loading).toBe(true);
    useRequestStore.getState().setLoading(false);
    expect(useRequestStore.getState().loading).toBe(false);
  });
});
