/**
 * Integration tests — collectionRunner
 *
 * Tests the full pipeline:
 *   executeRequest (axios) → runResponseAssertions → runAssertions (traces)
 *
 * Mocks: axios, traceStore, Tauri FS
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import axios from "axios";
import { runCollection } from "../../services/collectionRunner";
import { useTraceStore } from "../../store/traceStore";
import { Collection, Request, Trace, TraceSpan } from "../../types";

// ── Mocks ──────────────────────────────────────────────────────────────────────

vi.mock("axios");
vi.mock("../../services/workspaceService", () => ({
  saveRequest: vi.fn().mockResolvedValue(undefined),
  deleteRequestFile: vi.fn().mockResolvedValue(undefined),
  createCollectionDir: vi.fn().mockResolvedValue(undefined),
  deleteCollectionDir: vi.fn().mockResolvedValue(undefined),
}));

const mockedAxios = vi.mocked(axios);

// ── Helpers ────────────────────────────────────────────────────────────────────

function makeRequest(overrides: Partial<Request> = {}): Request {
  return {
    id: crypto.randomUUID(),
    name: "Test Request",
    method: "GET",
    url: "https://api.example.com/users",
    headers: [],
    params: [],
    body: { type: "none", content: "" },
    auth: { type: "none" },
    scripts: { pre: "", post: "" },
    ...overrides,
  };
}

function makeCollection(requests: Request[]): Collection {
  return { id: "col-1", name: "Test Collection", requests };
}

function makeAxiosResponse(status = 200, body = '{"ok":true}') {
  return {
    status,
    statusText: status === 200 ? "OK" : "Error",
    headers: { "content-type": "application/json" },
    data: body,
  };
}

function makeSpan(overrides: Partial<TraceSpan> = {}): TraceSpan {
  return {
    traceId: "t1", spanId: "s1", parentSpanId: undefined,
    name: "http.request", startTimeUnixNano: "0", endTimeUnixNano: "100000000",
    attributes: [], status: { code: 0 },
    serviceName: "api", durationMs: 50, startOffsetMs: 0, depth: 0, hasError: false,
    ...overrides,
  };
}

function makeTrace(spans: TraceSpan[]): Trace {
  return { traceId: "t1", spans, rootSpan: spans[0] };
}

const noResolve = (s: string) => s;

beforeEach(() => {
  vi.clearAllMocks();
  useTraceStore.setState({ traces: [], listening: false });
});

// ── Tests ──────────────────────────────────────────────────────────────────────

describe("collectionRunner — basic HTTP execution", () => {
  it("runs a single request and returns pass when no assertions", async () => {
    mockedAxios.request = vi.fn().mockResolvedValue(makeAxiosResponse());

    const col = makeCollection([makeRequest()]);
    const progress: ReturnType<typeof vi.fn>[] = [];
    const report = await runCollection(col, noResolve, (r) => progress.push(r as never), 0);

    expect(report.passed).toBe(1);
    expect(report.failed).toBe(0);
    expect(report.errors).toBe(0);
    expect(report.results[0].httpStatus).toBe(200);
  });

  it("marks request as error when axios throws", async () => {
    mockedAxios.request = vi.fn().mockRejectedValue(new Error("ECONNREFUSED"));

    const col = makeCollection([makeRequest()]);
    const report = await runCollection(col, noResolve, () => {}, 0);

    expect(report.errors).toBe(1);
    expect(report.results[0].status).toBe("error");
    expect(report.results[0].error).toContain("ECONNREFUSED");
  });

  it("marks request as error when URL is empty", async () => {
    const col = makeCollection([makeRequest({ url: "" })]);
    const report = await runCollection(col, noResolve, () => {}, 0);

    expect(report.errors).toBe(1);
    expect(report.results[0].error).toMatch(/No URL/i);
  });

  it("runs multiple requests in sequence", async () => {
    mockedAxios.request = vi.fn().mockResolvedValue(makeAxiosResponse());

    const col = makeCollection([
      makeRequest({ id: "r1", name: "First" }),
      makeRequest({ id: "r2", name: "Second" }),
      makeRequest({ id: "r3", name: "Third" }),
    ]);
    const report = await runCollection(col, noResolve, () => {}, 0);

    expect(report.passed).toBe(3);
    expect(report.results).toHaveLength(3);
  });

  it("continues running after one request fails", async () => {
    mockedAxios.request = vi.fn()
      .mockRejectedValueOnce(new Error("timeout"))
      .mockResolvedValue(makeAxiosResponse());

    const col = makeCollection([
      makeRequest({ id: "r1", name: "Fails" }),
      makeRequest({ id: "r2", name: "Passes" }),
    ]);
    const report = await runCollection(col, noResolve, () => {}, 0);

    expect(report.errors).toBe(1);
    expect(report.passed).toBe(1);
  });
});

describe("collectionRunner — response assertions integration", () => {
  it("passes when response assertion matches", async () => {
    mockedAxios.request = vi.fn().mockResolvedValue(makeAxiosResponse(200, '{"id":1}'));

    const req = makeRequest({
      responseAssertions: [{
        id: "ra1", enabled: true,
        source: "status", property: "", operator: "==", expected: "200",
      }],
    });
    const report = await runCollection(makeCollection([req]), noResolve, () => {}, 0);

    expect(report.passed).toBe(1);
    expect(report.results[0].responseAssertionResults![0].status).toBe("pass");
  });

  it("fails when response assertion does not match", async () => {
    mockedAxios.request = vi.fn().mockResolvedValue(makeAxiosResponse(404, "Not Found"));

    const req = makeRequest({
      responseAssertions: [{
        id: "ra1", enabled: true,
        source: "status", property: "", operator: "==", expected: "200",
      }],
    });
    const report = await runCollection(makeCollection([req]), noResolve, () => {}, 0);

    expect(report.failed).toBe(1);
    expect(report.results[0].responseAssertionResults![0].status).toBe("fail");
  });

  it("evaluates multiple response assertions and fails if any fail", async () => {
    mockedAxios.request = vi.fn().mockResolvedValue(
      makeAxiosResponse(200, '{"user":{"id":42,"name":"Alice"}}'),
    );

    const req = makeRequest({
      responseAssertions: [
        { id: "ra1", enabled: true, source: "status", property: "", operator: "==", expected: "200" },
        { id: "ra2", enabled: true, source: "body", property: "user.name", operator: "==", expected: "Bob" },
      ],
    });
    const report = await runCollection(makeCollection([req]), noResolve, () => {}, 0);

    expect(report.failed).toBe(1);
    const results = report.results[0].responseAssertionResults!;
    expect(results[0].status).toBe("pass");
    expect(results[1].status).toBe("fail");
  });
});

describe("collectionRunner — trace assertions integration", () => {
  it("passes trace assertions when traces match", async () => {
    mockedAxios.request = vi.fn().mockResolvedValue(makeAxiosResponse());
    useTraceStore.setState({
      traces: [makeTrace([makeSpan({ durationMs: 50 })])],
      listening: false,
    });

    const req = makeRequest({
      assertions: [{
        id: "a1", enabled: true, spanFilter: "",
        property: "duration", operator: "<", expected: "100",
      }],
    });
    const report = await runCollection(makeCollection([req]), noResolve, () => {}, 0);

    expect(report.passed).toBe(1);
    expect(report.results[0].traceAssertionResults![0].status).toBe("pass");
  });

  it("fails trace assertions when spans exceed threshold", async () => {
    mockedAxios.request = vi.fn().mockResolvedValue(makeAxiosResponse());
    useTraceStore.setState({
      traces: [makeTrace([makeSpan({ durationMs: 500 })])],
      listening: false,
    });

    const req = makeRequest({
      assertions: [{
        id: "a1", enabled: true, spanFilter: "",
        property: "duration", operator: "<", expected: "100",
      }],
    });
    const report = await runCollection(makeCollection([req]), noResolve, () => {}, 0);

    expect(report.failed).toBe(1);
    expect(report.results[0].traceAssertionResults![0].status).toBe("fail");
  });

  it("skips trace assertions when no traces received", async () => {
    mockedAxios.request = vi.fn().mockResolvedValue(makeAxiosResponse());
    useTraceStore.setState({ traces: [], listening: false });

    const req = makeRequest({
      assertions: [{
        id: "a1", enabled: true, spanFilter: "",
        property: "duration", operator: "<", expected: "100",
      }],
    });
    const report = await runCollection(makeCollection([req]), noResolve, () => {}, 0);

    expect(report.results[0].traceAssertionResults![0].status).toBe("skip");
  });
});

describe("collectionRunner — variable resolution integration", () => {
  it("resolves variables in URL before sending", async () => {
    mockedAxios.request = vi.fn().mockResolvedValue(makeAxiosResponse());

    const resolve = (s: string) => s.replace("{{BASE_URL}}", "https://api.example.com");
    const req = makeRequest({ url: "{{BASE_URL}}/users" });
    await runCollection(makeCollection([req]), resolve, () => {}, 0);

    const callArgs = (mockedAxios.request as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(callArgs.url).toBe("https://api.example.com/users");
  });

  it("resolves variables in headers before sending", async () => {
    mockedAxios.request = vi.fn().mockResolvedValue(makeAxiosResponse());

    const resolve = (s: string) => s.replace("{{TOKEN}}", "secret-token");
    const req = makeRequest({
      headers: [{ key: "X-Api-Key", value: "{{TOKEN}}", enabled: true }],
    });
    await runCollection(makeCollection([req]), resolve, () => {}, 0);

    const callArgs = (mockedAxios.request as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(callArgs.headers["X-Api-Key"]).toBe("secret-token");
  });
});

describe("collectionRunner — auth integration", () => {
  it("adds Bearer token to Authorization header", async () => {
    mockedAxios.request = vi.fn().mockResolvedValue(makeAxiosResponse());

    const req = makeRequest({
      auth: { type: "bearer", bearer: { token: "my-jwt-token" } },
    });
    await runCollection(makeCollection([req]), noResolve, () => {}, 0);

    const callArgs = (mockedAxios.request as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(callArgs.headers["Authorization"]).toBe("Bearer my-jwt-token");
  });

  it("adds Basic auth header with base64 encoded credentials", async () => {
    mockedAxios.request = vi.fn().mockResolvedValue(makeAxiosResponse());

    const req = makeRequest({
      auth: { type: "basic", basic: { username: "user", password: "pass" } },
    });
    await runCollection(makeCollection([req]), noResolve, () => {}, 0);

    const callArgs = (mockedAxios.request as ReturnType<typeof vi.fn>).mock.calls[0][0];
    const expected = `Basic ${btoa("user:pass")}`;
    expect(callArgs.headers["Authorization"]).toBe(expected);
  });

  it("adds API key to header", async () => {
    mockedAxios.request = vi.fn().mockResolvedValue(makeAxiosResponse());

    const req = makeRequest({
      auth: { type: "api-key", apiKey: { key: "X-Api-Key", value: "abc123", in: "header" } },
    });
    await runCollection(makeCollection([req]), noResolve, () => {}, 0);

    const callArgs = (mockedAxios.request as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(callArgs.headers["X-Api-Key"]).toBe("abc123");
  });

  it("adds API key to query params", async () => {
    mockedAxios.request = vi.fn().mockResolvedValue(makeAxiosResponse());

    const req = makeRequest({
      auth: { type: "api-key", apiKey: { key: "api_key", value: "xyz", in: "query" } },
    });
    await runCollection(makeCollection([req]), noResolve, () => {}, 0);

    const callArgs = (mockedAxios.request as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(callArgs.params["api_key"]).toBe("xyz");
  });
});

describe("collectionRunner — progress callbacks", () => {
  it("calls onProgress with 'running' then final status", async () => {
    mockedAxios.request = vi.fn().mockResolvedValue(makeAxiosResponse());

    const calls: string[] = [];
    const req = makeRequest();
    await runCollection(makeCollection([req]), noResolve, (r) => calls.push(r.status), 0);

    expect(calls[0]).toBe("running");
    expect(calls[1]).toBe("pass");
  });

  it("calls onProgress with 'running' then 'error' on failure", async () => {
    mockedAxios.request = vi.fn().mockRejectedValue(new Error("network error"));

    const calls: string[] = [];
    await runCollection(makeCollection([makeRequest()]), noResolve, (r) => calls.push(r.status), 0);

    expect(calls[0]).toBe("running");
    expect(calls[1]).toBe("error");
  });

  it("report includes correct timing info", async () => {
    mockedAxios.request = vi.fn().mockResolvedValue(makeAxiosResponse());

    const report = await runCollection(makeCollection([makeRequest()]), noResolve, () => {}, 0);

    expect(report.duration).toBeGreaterThanOrEqual(0);
    expect(report.startTime).toBeLessThanOrEqual(Date.now());
    expect(report.collectionName).toBe("Test Collection");
  });
});
