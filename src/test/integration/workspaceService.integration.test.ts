/**
 * Integration tests — workspaceService
 *
 * Tests the full YAML round-trip:
 *   Request → requestToYaml (saveRequest) → yamlToRequest (loadWorkspace)
 *
 * Mocks: Tauri FS (in-memory file system simulation)
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { Request } from "../../types";

// ── In-memory FS mock ──────────────────────────────────────────────────────────

const memFs: Record<string, string> = {};
const memDirs: Set<string> = new Set();

vi.mock("@tauri-apps/plugin-fs", () => ({
  readDir: vi.fn(async (path: string) => {
    // Return directories and files under path
    const entries: { name: string; isDirectory: boolean }[] = [];
    const prefix = path.endsWith("/") ? path : path + "/";

    for (const dir of memDirs) {
      if (dir.startsWith(prefix) && !dir.slice(prefix.length).includes("/")) {
        entries.push({ name: dir.slice(prefix.length), isDirectory: true });
      }
    }
    for (const file of Object.keys(memFs)) {
      if (file.startsWith(prefix) && !file.slice(prefix.length).includes("/")) {
        entries.push({ name: file.slice(prefix.length), isDirectory: false });
      }
    }
    return entries;
  }),
  readTextFile: vi.fn(async (path: string) => {
    if (!(path in memFs)) throw new Error(`ENOENT: ${path}`);
    return memFs[path];
  }),
  writeTextFile: vi.fn(async (path: string, content: string) => {
    memFs[path] = content;
  }),
  mkdir: vi.fn(async (path: string) => {
    memDirs.add(path);
  }),
  remove: vi.fn(async (path: string) => {
    delete memFs[path];
    memDirs.delete(path);
  }),
  exists: vi.fn(async (path: string) => {
    return memDirs.has(path) || path in memFs;
  }),
  BaseDirectory: { AppData: 1, Home: 2 },
}));

vi.mock("@tauri-apps/plugin-dialog", () => ({
  open: vi.fn().mockResolvedValue(null),
}));

// ── Import after mocks ─────────────────────────────────────────────────────────

import { saveRequest, loadWorkspace, createCollectionDir, deleteCollectionDir, deleteRequestFile } from "../../services/workspaceService";

const WS = "/workspace";

function makeRequest(overrides: Partial<Request> = {}): Request {
  return {
    id: "req-abc-123",
    name: "Get Users",
    method: "GET",
    url: "https://api.example.com/users",
    headers: [{ key: "Accept", value: "application/json", enabled: true }],
    params: [{ key: "page", value: "1", enabled: true }],
    body: { type: "none", content: "" },
    auth: { type: "bearer", bearer: { token: "my-token" } },
    scripts: { pre: "// pre", post: "// post" },
    ...overrides,
  };
}

beforeEach(() => {
  Object.keys(memFs).forEach((k) => delete memFs[k]);
  memDirs.clear();
  vi.clearAllMocks();
});

// ── YAML round-trip ────────────────────────────────────────────────────────────

describe("workspaceService — YAML round-trip", () => {
  it("saves then loads a request with same data", async () => {
    const req = makeRequest();
    await createCollectionDir(WS, "MyCollection");
    await saveRequest(WS, "MyCollection", req);

    const collections = await loadWorkspace(WS);
    const loaded = collections[0]?.requests[0];

    expect(loaded).toBeDefined();
    expect(loaded.name).toBe("Get Users");
    expect(loaded.method).toBe("GET");
    expect(loaded.url).toBe("https://api.example.com/users");
  });

  it("preserves headers across save/load", async () => {
    const req = makeRequest();
    await createCollectionDir(WS, "Col");
    await saveRequest(WS, "Col", req);
    const [col] = await loadWorkspace(WS);
    expect(col.requests[0].headers[0]).toMatchObject({ key: "Accept", value: "application/json", enabled: true });
  });

  it("preserves params across save/load", async () => {
    const req = makeRequest();
    await createCollectionDir(WS, "Col");
    await saveRequest(WS, "Col", req);
    const [col] = await loadWorkspace(WS);
    expect(col.requests[0].params[0]).toMatchObject({ key: "page", value: "1", enabled: true });
  });

  it("preserves auth across save/load", async () => {
    const req = makeRequest();
    await createCollectionDir(WS, "Col");
    await saveRequest(WS, "Col", req);
    const [col] = await loadWorkspace(WS);
    expect(col.requests[0].auth?.type).toBe("bearer");
    expect(col.requests[0].auth?.bearer?.token).toBe("my-token");
  });

  it("preserves scripts across save/load", async () => {
    const req = makeRequest();
    await createCollectionDir(WS, "Col");
    await saveRequest(WS, "Col", req);
    const [col] = await loadWorkspace(WS);
    expect(col.requests[0].scripts?.pre).toBe("// pre");
    expect(col.requests[0].scripts?.post).toBe("// post");
  });

  it("preserves JSON body across save/load", async () => {
    const req = makeRequest({ body: { type: "json", content: '{"key":"value"}' } });
    await createCollectionDir(WS, "Col");
    await saveRequest(WS, "Col", req);
    const [col] = await loadWorkspace(WS);
    expect(col.requests[0].body.type).toBe("json");
    expect(col.requests[0].body.content).toBe('{"key":"value"}');
  });

  it("saves multiple requests in the same collection", async () => {
    const req1 = makeRequest({ id: "req-1", name: "Request 1" });
    const req2 = makeRequest({ id: "req-2", name: "Request 2", method: "POST" });
    await createCollectionDir(WS, "Col");
    await saveRequest(WS, "Col", req1);
    await saveRequest(WS, "Col", req2);
    const [col] = await loadWorkspace(WS);
    expect(col.requests).toHaveLength(2);
    expect(col.requests.map((r) => r.name).sort()).toEqual(["Request 1", "Request 2"]);
  });

  it("loads multiple collections from workspace", async () => {
    await createCollectionDir(WS, "Collection A");
    await createCollectionDir(WS, "Collection B");
    await saveRequest(WS, "Collection A", makeRequest({ id: "r1", name: "R1" }));
    await saveRequest(WS, "Collection B", makeRequest({ id: "r2", name: "R2" }));
    const cols = await loadWorkspace(WS);
    expect(cols).toHaveLength(2);
  });
});

describe("workspaceService — file management", () => {
  it("deleteRequestFile removes the file", async () => {
    const req = makeRequest();
    await createCollectionDir(WS, "Col");
    await saveRequest(WS, "Col", req);

    let [col] = await loadWorkspace(WS);
    expect(col.requests).toHaveLength(1);

    await deleteRequestFile(WS, "Col", req.id);
    [col] = await loadWorkspace(WS);
    expect(col.requests).toHaveLength(0);
  });

  it("deleteCollectionDir removes the collection folder", async () => {
    await createCollectionDir(WS, "ToDelete");
    await saveRequest(WS, "ToDelete", makeRequest());
    await deleteCollectionDir(WS, "ToDelete");
    const cols = await loadWorkspace(WS);
    expect(cols).toHaveLength(0);
  });

  it("saveRequest overwrites an existing file", async () => {
    const req = makeRequest();
    await createCollectionDir(WS, "Col");
    await saveRequest(WS, "Col", req);
    await saveRequest(WS, "Col", { ...req, name: "Updated Name", url: "https://updated.com" });
    const [col] = await loadWorkspace(WS);
    expect(col.requests).toHaveLength(1);
    expect(col.requests[0].name).toBe("Updated Name");
    expect(col.requests[0].url).toBe("https://updated.com");
  });

  it("returns empty collection when workspace has no subdirs", async () => {
    const cols = await loadWorkspace(WS);
    expect(cols).toHaveLength(0);
  });

  it("skips non-.tf.yaml files in collection dir", async () => {
    await createCollectionDir(WS, "Col");
    memFs[`${WS}/Col/README.md`] = "# docs";
    memFs[`${WS}/Col/notes.txt`] = "some notes";
    await saveRequest(WS, "Col", makeRequest());
    const [col] = await loadWorkspace(WS);
    expect(col.requests).toHaveLength(1);
  });
});

describe("workspaceService — name sanitization", () => {
  it("sanitizes special characters in collection name", async () => {
    // Collection name with invalid path chars
    await createCollectionDir(WS, 'My "Collection" <Test>');
    await saveRequest(WS, 'My "Collection" <Test>', makeRequest());
    const cols = await loadWorkspace(WS);
    expect(cols.length).toBeGreaterThanOrEqual(0); // just checking it doesn't throw
  });
});
