import { describe, it, expect } from "vitest";
import { runResponseAssertions } from "../services/responseAssertionRunner";
import { ResponseAssertion, ResponseData } from "../types";

// ── Helpers ────────────────────────────────────────────────────────────────────

function makeResponse(overrides: Partial<ResponseData> = {}): ResponseData {
  return {
    status: 200,
    statusText: "OK",
    headers: { "content-type": "application/json", "x-request-id": "abc-123" },
    body: JSON.stringify({ user: { id: 42, name: "Alice" }, items: [{ id: 1 }, { id: 2 }] }),
    duration: 120,
    size: 256,
    ...overrides,
  };
}

function makeAssertion(overrides: Partial<ResponseAssertion> = {}): ResponseAssertion {
  return {
    id: "r-1",
    enabled: true,
    source: "status",
    property: "",
    operator: "==",
    expected: "200",
    ...overrides,
  };
}

// ── Status assertions ──────────────────────────────────────────────────────────

describe("status assertions", () => {
  it("passes when status == 200", () => {
    const [r] = runResponseAssertions([makeAssertion()], makeResponse());
    expect(r.status).toBe("pass");
  });

  it("fails when status != 200 but expected 200", () => {
    const [r] = runResponseAssertions([makeAssertion()], makeResponse({ status: 404 }));
    expect(r.status).toBe("fail");
    expect(r.message).toMatch(/404/);
  });

  it("passes status < 300", () => {
    const [r] = runResponseAssertions(
      [makeAssertion({ operator: "<", expected: "300" })],
      makeResponse({ status: 201 }),
    );
    expect(r.status).toBe("pass");
  });

  it("passes status >= 400 for error scenarios", () => {
    const [r] = runResponseAssertions(
      [makeAssertion({ operator: ">=", expected: "400" })],
      makeResponse({ status: 404 }),
    );
    expect(r.status).toBe("pass");
  });
});

// ── Header assertions ──────────────────────────────────────────────────────────

describe("header assertions", () => {
  it("passes when content-type contains json", () => {
    const [r] = runResponseAssertions(
      [makeAssertion({ source: "header", property: "content-type", operator: "contains", expected: "json" })],
      makeResponse(),
    );
    expect(r.status).toBe("pass");
  });

  it("is case-insensitive for header name lookup", () => {
    const [r] = runResponseAssertions(
      [makeAssertion({ source: "header", property: "Content-Type", operator: "contains", expected: "json" })],
      makeResponse(),
    );
    expect(r.status).toBe("pass");
  });

  it("fails when header does not match", () => {
    const [r] = runResponseAssertions(
      [makeAssertion({ source: "header", property: "content-type", operator: "==", expected: "text/plain" })],
      makeResponse(),
    );
    expect(r.status).toBe("fail");
  });

  it("checks exists on present header", () => {
    const [r] = runResponseAssertions(
      [makeAssertion({ source: "header", property: "x-request-id", operator: "exists", expected: "" })],
      makeResponse(),
    );
    expect(r.status).toBe("pass");
  });

  it("checks not-exists on missing header", () => {
    const [r] = runResponseAssertions(
      [makeAssertion({ source: "header", property: "x-missing-header", operator: "not-exists", expected: "" })],
      makeResponse(),
    );
    expect(r.status).toBe("pass");
  });
});

// ── Body JSON path assertions ──────────────────────────────────────────────────

describe("body assertions", () => {
  it("passes on root body contains check", () => {
    const [r] = runResponseAssertions(
      [makeAssertion({ source: "body", property: "", operator: "contains", expected: "Alice" })],
      makeResponse(),
    );
    expect(r.status).toBe("pass");
  });

  it("resolves nested JSON path user.id", () => {
    const [r] = runResponseAssertions(
      [makeAssertion({ source: "body", property: "user.id", operator: "==", expected: "42" })],
      makeResponse(),
    );
    expect(r.status).toBe("pass");
  });

  it("resolves nested JSON path user.name", () => {
    const [r] = runResponseAssertions(
      [makeAssertion({ source: "body", property: "user.name", operator: "==", expected: "Alice" })],
      makeResponse(),
    );
    expect(r.status).toBe("pass");
  });

  it("resolves array index items[0].id", () => {
    const [r] = runResponseAssertions(
      [makeAssertion({ source: "body", property: "items[0].id", operator: "==", expected: "1" })],
      makeResponse(),
    );
    expect(r.status).toBe("pass");
  });

  it("returns fail for missing JSON path", () => {
    const [r] = runResponseAssertions(
      [makeAssertion({ source: "body", property: "user.missing", operator: "exists", expected: "" })],
      makeResponse(),
    );
    expect(r.status).toBe("fail");
  });

  it("handles invalid JSON body gracefully", () => {
    const [r] = runResponseAssertions(
      [makeAssertion({ source: "body", property: "user.id", operator: "==", expected: "42" })],
      makeResponse({ body: "not json" }),
    );
    expect(r.status).toBe("fail");
  });
});

// ── Duration / size assertions ─────────────────────────────────────────────────

describe("duration and size assertions", () => {
  it("passes duration < 200", () => {
    const [r] = runResponseAssertions(
      [makeAssertion({ source: "duration", operator: "<", expected: "200" })],
      makeResponse({ duration: 120 }),
    );
    expect(r.status).toBe("pass");
  });

  it("fails duration > 200 when actual is 120", () => {
    const [r] = runResponseAssertions(
      [makeAssertion({ source: "duration", operator: ">", expected: "200" })],
      makeResponse({ duration: 120 }),
    );
    expect(r.status).toBe("fail");
  });

  it("passes size <= 1000", () => {
    const [r] = runResponseAssertions(
      [makeAssertion({ source: "size", operator: "<=", expected: "1000" })],
      makeResponse({ size: 256 }),
    );
    expect(r.status).toBe("pass");
  });
});

// ── Disabled assertions ────────────────────────────────────────────────────────

describe("disabled assertions", () => {
  it("skips disabled assertions", () => {
    const [r] = runResponseAssertions(
      [makeAssertion({ enabled: false })],
      makeResponse(),
    );
    expect(r.status).toBe("skip");
  });
});

// ── Multiple assertions ────────────────────────────────────────────────────────

describe("multiple assertions", () => {
  it("evaluates each assertion independently", () => {
    const assertions: ResponseAssertion[] = [
      makeAssertion({ id: "a1", source: "status", operator: "==", expected: "200" }),
      makeAssertion({ id: "a2", source: "header", property: "content-type", operator: "contains", expected: "json" }),
      makeAssertion({ id: "a3", source: "body", property: "user.name", operator: "==", expected: "Alice" }),
      makeAssertion({ id: "a4", source: "duration", operator: "<", expected: "500" }),
    ];
    const results = runResponseAssertions(assertions, makeResponse());
    expect(results.every((r) => r.status === "pass")).toBe(true);
  });

  it("returns correct count for mixed pass/fail", () => {
    const assertions: ResponseAssertion[] = [
      makeAssertion({ id: "a1", source: "status", operator: "==", expected: "200" }),
      makeAssertion({ id: "a2", source: "status", operator: "==", expected: "404" }),
    ];
    const results = runResponseAssertions(assertions, makeResponse());
    expect(results.filter((r) => r.status === "pass")).toHaveLength(1);
    expect(results.filter((r) => r.status === "fail")).toHaveLength(1);
  });
});
