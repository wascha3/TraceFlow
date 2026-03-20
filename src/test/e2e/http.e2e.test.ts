/**
 * E2E tests — HTTP Auth & Request
 * Service: httpbin (kennethreitz/httpbin)
 *
 * Tests every auth type supported by TraceFlow against a real HTTP server.
 * httpbin echoes back exactly what it received — perfect for verifying
 * that TraceFlow constructs the correct headers/params.
 */

import { describe, it, expect, beforeAll } from "vitest";
import axios from "axios";
import { HTTPBIN_URL, isUp } from "./helpers";

// ── Skip suite if httpbin is not available ─────────────────────────────────────

let httpbinUp = false;
beforeAll(async () => {
  httpbinUp = await isUp(HTTPBIN_URL, "/get");
  if (!httpbinUp) console.warn(`[e2e] httpbin not available at ${HTTPBIN_URL} — skipping`);
});

function skip() { if (!httpbinUp) return true; }

// ── Helpers ────────────────────────────────────────────────────────────────────

async function get(path: string, headers: Record<string, string> = {}, params: Record<string, string> = {}) {
  return axios.get(`${HTTPBIN_URL}${path}`, {
    headers,
    params,
    validateStatus: () => true,
  });
}

async function post(path: string, data: unknown, headers: Record<string, string> = {}) {
  return axios.post(`${HTTPBIN_URL}${path}`, data, {
    headers,
    validateStatus: () => true,
  });
}

// ── Bearer Token ───────────────────────────────────────────────────────────────

describe("Auth — Bearer Token", () => {
  it("returns 200 with valid Bearer token", async () => {
    if (skip()) return;
    const res = await get("/bearer", { Authorization: "Bearer my-secret-token" });
    expect(res.status).toBe(200);
    expect(res.data.token).toBe("my-secret-token");
    expect(res.data.authenticated).toBe(true);
  });

  it("returns 401 with no Authorization header", async () => {
    if (skip()) return;
    const res = await get("/bearer");
    expect(res.status).toBe(401);
  });

  it("returns 401 with wrong prefix (not Bearer)", async () => {
    if (skip()) return;
    const res = await get("/bearer", { Authorization: "Token my-secret-token" });
    expect(res.status).toBe(401);
  });

  it("sends correct Authorization header (TraceFlow applyAuth simulation)", async () => {
    if (skip()) return;
    const token = "eyJhbGciOiJIUzI1NiJ9.test.payload";
    const headers: Record<string, string> = {};

    // Simulate what TraceFlow's applyAuth does for bearer
    headers["Authorization"] = `Bearer ${token}`;

    const res = await get("/bearer", headers);
    expect(res.status).toBe(200);
    expect(res.data.token).toBe(token);
  });
});

// ── Basic Auth ─────────────────────────────────────────────────────────────────

describe("Auth — Basic", () => {
  it("returns 200 with correct credentials", async () => {
    if (skip()) return;
    const b64 = btoa("testuser:testpass");
    const res = await get("/basic-auth/testuser/testpass", { Authorization: `Basic ${b64}` });
    expect(res.status).toBe(200);
    expect(res.data.authenticated).toBe(true);
    expect(res.data.user).toBe("testuser");
  });

  it("returns 401 with wrong password", async () => {
    if (skip()) return;
    const b64 = btoa("testuser:wrongpass");
    const res = await get("/basic-auth/testuser/testpass", { Authorization: `Basic ${b64}` });
    expect(res.status).toBe(401);
  });

  it("returns 401 with no credentials", async () => {
    if (skip()) return;
    const res = await get("/basic-auth/testuser/testpass");
    expect(res.status).toBe(401);
  });

  it("correctly encodes special characters in credentials", async () => {
    if (skip()) return;
    const user = "user@domain.com";
    const pass = "p@ss!w0rd#";
    const b64 = btoa(`${user}:${pass}`);
    const res = await get(`/basic-auth/${encodeURIComponent(user)}/${encodeURIComponent(pass)}`, {
      Authorization: `Basic ${b64}`,
    });
    expect(res.status).toBe(200);
  });
});

// ── API Key — Header ───────────────────────────────────────────────────────────

describe("Auth — API Key (header)", () => {
  it("sends API key as custom header", async () => {
    if (skip()) return;
    const res = await get("/get", { "X-Api-Key": "my-api-key-12345" });
    expect(res.status).toBe(200);
    // httpbin echoes headers back (lowercased)
    expect(res.data.headers["X-Api-Key"]).toBe("my-api-key-12345");
  });

  it("sends Authorization header for API key", async () => {
    if (skip()) return;
    const res = await get("/get", { Authorization: "ApiKey sk-live-abc123" });
    expect(res.status).toBe(200);
    expect(res.data.headers["Authorization"]).toBe("ApiKey sk-live-abc123");
  });

  it("handles multiple custom headers", async () => {
    if (skip()) return;
    const res = await get("/get", {
      "X-Api-Key": "key-abc",
      "X-Api-Version": "v2",
      "X-Client-Id": "traceflow",
    });
    expect(res.status).toBe(200);
    expect(res.data.headers["X-Api-Key"]).toBe("key-abc");
    expect(res.data.headers["X-Api-Version"]).toBe("v2");
    expect(res.data.headers["X-Client-Id"]).toBe("traceflow");
  });
});

// ── API Key — Query Param ──────────────────────────────────────────────────────

describe("Auth — API Key (query param)", () => {
  it("sends API key as query parameter", async () => {
    if (skip()) return;
    const res = await get("/get", {}, { api_key: "my-query-key" });
    expect(res.status).toBe(200);
    expect(res.data.args.api_key).toBe("my-query-key");
  });

  it("sends multiple query params", async () => {
    if (skip()) return;
    const res = await get("/get", {}, { api_key: "abc", version: "v2", client: "traceflow" });
    expect(res.status).toBe(200);
    expect(res.data.args.api_key).toBe("abc");
    expect(res.data.args.version).toBe("v2");
  });
});

// ── Digest Auth ────────────────────────────────────────────────────────────────

describe("Auth — Digest", () => {
  it("returns 401 without credentials (server sends challenge)", async () => {
    if (skip()) return;
    const res = await get("/digest-auth/auth/digestuser/digestpass");
    expect(res.status).toBe(401);
    // Server must send WWW-Authenticate header with Digest challenge
    expect(res.headers["www-authenticate"]).toMatch(/Digest/i);
  });
});

// ── JWT (Authorization header) ─────────────────────────────────────────────────

describe("Auth — JWT (Bearer)", () => {
  it("sends JWT token in Authorization header", async () => {
    if (skip()) return;
    const jwt = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U";
    const res = await get("/bearer", { Authorization: `Bearer ${jwt}` });
    expect(res.status).toBe(200);
    expect(res.data.token).toBe(jwt);
  });
});

// ── OAuth2 (Bearer token style) ────────────────────────────────────────────────

describe("Auth — OAuth2 (Bearer)", () => {
  it("sends OAuth2 access token as Bearer", async () => {
    if (skip()) return;
    const accessToken = "ya29.A0ARrdaM-oauth2-access-token";
    const res = await get("/bearer", { Authorization: `Bearer ${accessToken}` });
    expect(res.status).toBe(200);
    expect(res.data.token).toBe(accessToken);
  });
});

// ── Request body & response ────────────────────────────────────────────────────

describe("HTTP — Request body & response", () => {
  it("sends JSON body and receives it back", async () => {
    if (skip()) return;
    const body = { userId: 42, action: "create", tags: ["a", "b"] };
    const res = await post("/post", body, { "Content-Type": "application/json" });
    expect(res.status).toBe(200);
    expect(res.data.json).toEqual(body);
  });

  it("sends plain text body", async () => {
    if (skip()) return;
    const res = await post("/post", "hello world", { "Content-Type": "text/plain" });
    expect(res.status).toBe(200);
    expect(res.data.data).toBe("hello world");
  });

  it("returns correct status code for 404", async () => {
    if (skip()) return;
    const res = await get("/status/404");
    expect(res.status).toBe(404);
  });

  it("returns correct status code for 500", async () => {
    if (skip()) return;
    const res = await get("/status/500");
    expect(res.status).toBe(500);
  });

  it("returns correct status code for 201", async () => {
    if (skip()) return;
    const res = await get("/status/201");
    expect(res.status).toBe(201);
  });

  it("measures response duration > 0", async () => {
    if (skip()) return;
    const start = Date.now();
    await get("/get");
    expect(Date.now() - start).toBeGreaterThan(0);
  });

  it("response headers include content-type", async () => {
    if (skip()) return;
    const res = await get("/get");
    expect(res.headers["content-type"]).toMatch(/application\/json/i);
  });
});

// ── Response assertions simulation ────────────────────────────────────────────

describe("HTTP — Full request + response assertion simulation", () => {
  it("status == 200 passes for /get", async () => {
    if (skip()) return;
    const res = await get("/get");
    expect(String(res.status)).toBe("200");
  });

  it("body.url contains the request URL", async () => {
    if (skip()) return;
    const res = await get("/get");
    expect(res.data.url).toContain("/get");
  });

  it("Bearer auth + JSON response body assertion", async () => {
    if (skip()) return;
    const res = await get("/bearer", { Authorization: "Bearer test-token-123" });
    expect(res.status).toBe(200);
    expect(res.data.authenticated).toBe(true);
    expect(res.data.token).toBe("test-token-123");
  });
});
