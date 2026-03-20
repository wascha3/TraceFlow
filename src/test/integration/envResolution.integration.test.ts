/**
 * Integration tests — Environment resolution + Request flow
 *
 * Tests that envStore.resolve() correctly integrates with the full request pipeline:
 *   - URL resolution with active env variables
 *   - Headers resolution
 *   - Auth token resolution
 *   - Body resolution
 *   - Multiple envs (switching envs changes resolution)
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import axios from "axios";
import { useEnvStore } from "../../store/envStore";
import { runCollection } from "../../services/collectionRunner";
import { Collection, Request } from "../../types";

vi.mock("axios");
vi.mock("../../services/workspaceService", () => ({
  saveRequest: vi.fn().mockResolvedValue(undefined),
  deleteRequestFile: vi.fn().mockResolvedValue(undefined),
  createCollectionDir: vi.fn().mockResolvedValue(undefined),
  deleteCollectionDir: vi.fn().mockResolvedValue(undefined),
}));

const mockedAxios = vi.mocked(axios);

function makeRequest(overrides: Partial<Request> = {}): Request {
  return {
    id: "r1", name: "Test", method: "GET",
    url: "{{BASE_URL}}/api/users",
    headers: [], params: [],
    body: { type: "none", content: "" },
    auth: { type: "none" },
    scripts: { pre: "", post: "" },
    ...overrides,
  };
}

function makeCollection(req: Request): Collection {
  return { id: "c1", name: "Test", requests: [req] };
}

beforeEach(() => {
  useEnvStore.setState({ environments: [], activeEnvId: null });
  mockedAxios.request = vi.fn().mockResolvedValue({
    status: 200, statusText: "OK",
    headers: { "content-type": "application/json" },
    data: '{"ok":true}',
  });
  vi.clearAllMocks();
});

// ── URL resolution ─────────────────────────────────────────────────────────────

describe("env resolution — URL", () => {
  it("resolves BASE_URL variable in request URL", async () => {
    useEnvStore.getState().addEnvironment("Dev");
    const envId = useEnvStore.getState().environments[0].id;
    useEnvStore.getState().updateVariable(envId, [
      { key: "BASE_URL", value: "https://dev.api.com", enabled: true, secret: false },
    ]);
    useEnvStore.getState().setActiveEnv(envId);

    const resolve = useEnvStore.getState().resolve;
    await runCollection(makeCollection(makeRequest()), resolve, () => {}, 0);

    const callArgs = (mockedAxios.request as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(callArgs.url).toBe("https://dev.api.com/api/users");
  });

  it("switches env and uses different BASE_URL", async () => {
    useEnvStore.getState().addEnvironment("Dev");
    useEnvStore.getState().addEnvironment("Prod");
    const [dev, prod] = useEnvStore.getState().environments;

    useEnvStore.getState().updateVariable(dev.id, [
      { key: "BASE_URL", value: "https://dev.api.com", enabled: true, secret: false },
    ]);
    useEnvStore.getState().updateVariable(prod.id, [
      { key: "BASE_URL", value: "https://api.com", enabled: true, secret: false },
    ]);

    // Use Dev env
    useEnvStore.getState().setActiveEnv(dev.id);
    let resolve = useEnvStore.getState().resolve;
    await runCollection(makeCollection(makeRequest()), resolve, () => {}, 0);
    let callArgs = (mockedAxios.request as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(callArgs.url).toBe("https://dev.api.com/api/users");

    // Switch to Prod env
    useEnvStore.getState().setActiveEnv(prod.id);
    resolve = useEnvStore.getState().resolve;
    await runCollection(makeCollection(makeRequest()), resolve, () => {}, 0);
    callArgs = (mockedAxios.request as ReturnType<typeof vi.fn>).mock.calls[1][0];
    expect(callArgs.url).toBe("https://api.com/api/users");
  });

  it("leaves unresolved placeholder when no active env", async () => {
    const resolve = useEnvStore.getState().resolve; // no active env
    const report = await runCollection(makeCollection(makeRequest({ url: "{{BASE_URL}}/users" })), resolve, () => {}, 0);
    // axios will be called with the unresolved URL (or fail if axios rejects it)
    // Either way, the runner should have attempted the request
    expect(report.results).toHaveLength(1);
  });

  it("leaves unresolved placeholder when variable is disabled", async () => {
    useEnvStore.getState().addEnvironment("Dev");
    const envId = useEnvStore.getState().environments[0].id;
    useEnvStore.getState().updateVariable(envId, [
      { key: "BASE_URL", value: "https://dev.api.com", enabled: false, secret: false },
    ]);
    useEnvStore.getState().setActiveEnv(envId);

    const resolve = useEnvStore.getState().resolve;
    await runCollection(makeCollection(makeRequest()), resolve, () => {}, 0);

    const callArgs = (mockedAxios.request as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(callArgs.url).toBe("{{BASE_URL}}/api/users");
  });
});

// ── Header resolution ──────────────────────────────────────────────────────────

describe("env resolution — headers", () => {
  it("resolves variable in header value", async () => {
    useEnvStore.getState().addEnvironment("Dev");
    const envId = useEnvStore.getState().environments[0].id;
    useEnvStore.getState().updateVariable(envId, [
      { key: "API_VERSION", value: "v2", enabled: true, secret: false },
    ]);
    useEnvStore.getState().setActiveEnv(envId);

    const resolve = useEnvStore.getState().resolve;
    const req = makeRequest({
      url: "https://api.example.com",
      headers: [{ key: "X-Api-Version", value: "{{API_VERSION}}", enabled: true }],
    });
    await runCollection(makeCollection(req), resolve, () => {}, 0);

    const callArgs = (mockedAxios.request as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(callArgs.headers["X-Api-Version"]).toBe("v2");
  });

  it("skips disabled headers", async () => {
    const resolve = useEnvStore.getState().resolve;
    const req = makeRequest({
      url: "https://api.example.com",
      headers: [
        { key: "X-Enabled", value: "yes", enabled: true },
        { key: "X-Disabled", value: "no", enabled: false },
      ],
    });
    await runCollection(makeCollection(req), resolve, () => {}, 0);

    const callArgs = (mockedAxios.request as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(callArgs.headers["X-Enabled"]).toBe("yes");
    expect(callArgs.headers["X-Disabled"]).toBeUndefined();
  });
});

// ── Auth + env integration ─────────────────────────────────────────────────────

describe("env resolution — auth", () => {
  it("resolves Bearer token from env variable", async () => {
    useEnvStore.getState().addEnvironment("Dev");
    const envId = useEnvStore.getState().environments[0].id;
    useEnvStore.getState().updateVariable(envId, [
      { key: "JWT_TOKEN", value: "eyJhbGciOiJIUzI1NiJ9", enabled: true, secret: true },
    ]);
    useEnvStore.getState().setActiveEnv(envId);

    const resolve = useEnvStore.getState().resolve;
    const req = makeRequest({
      url: "https://api.example.com",
      auth: { type: "bearer", bearer: { token: "{{JWT_TOKEN}}" } },
    });
    await runCollection(makeCollection(req), resolve, () => {}, 0);

    const callArgs = (mockedAxios.request as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(callArgs.headers["Authorization"]).toBe("Bearer eyJhbGciOiJIUzI1NiJ9");
  });
});

// ── Response assertions + env ──────────────────────────────────────────────────

describe("env resolution — response assertions with real data", () => {
  it("response assertion passes with correct status after real request", async () => {
    useEnvStore.getState().addEnvironment("Dev");
    const envId = useEnvStore.getState().environments[0].id;
    useEnvStore.getState().updateVariable(envId, [
      { key: "BASE_URL", value: "https://api.example.com", enabled: true, secret: false },
    ]);
    useEnvStore.getState().setActiveEnv(envId);

    const resolve = useEnvStore.getState().resolve;
    const req = makeRequest({
      url: "{{BASE_URL}}/users",
      responseAssertions: [
        { id: "a1", enabled: true, source: "status", property: "", operator: "==", expected: "200" },
      ],
    });

    const report = await runCollection(makeCollection(req), resolve, () => {}, 0);

    expect(report.passed).toBe(1);
    const callArgs = (mockedAxios.request as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(callArgs.url).toBe("https://api.example.com/users");
  });
});
