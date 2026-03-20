import { describe, it, expect } from "vitest";
import { runAssertions, matchesSpanSelector } from "../services/assertionRunner";
import { TraceSpan, Trace, TraceAssertion } from "../types";

// ── Helpers ────────────────────────────────────────────────────────────────────

function makeSpan(overrides: Partial<TraceSpan> = {}): TraceSpan {
  return {
    traceId: "trace-1",
    spanId: "span-1",
    parentSpanId: undefined,
    name: "http.request",
    startTimeUnixNano: "1000000000",
    endTimeUnixNano: "1100000000",
    attributes: [],
    status: { code: 0 },
    serviceName: "api-service",
    durationMs: 100,
    startOffsetMs: 0,
    depth: 0,
    hasError: false,
    ...overrides,
  };
}

function makeTrace(spans: TraceSpan[]): Trace {
  return { traceId: "trace-1", spans, rootSpan: spans[0] };
}

function makeAssertion(overrides: Partial<TraceAssertion> = {}): TraceAssertion {
  return {
    id: "a-1",
    enabled: true,
    spanFilter: "",
    property: "duration",
    operator: "<",
    expected: "200",
    ...overrides,
  };
}

// ── matchesSpanSelector ────────────────────────────────────────────────────────

describe("matchesSpanSelector", () => {
  const span = makeSpan({ name: "db.query", serviceName: "db-service" });

  it("empty selector matches all spans", () => {
    expect(matchesSpanSelector(span, "")).toBe(true);
    expect(matchesSpanSelector(span, "   ")).toBe(true);
  });

  it("plain text matches span name (case-insensitive)", () => {
    expect(matchesSpanSelector(span, "db")).toBe(true);
    expect(matchesSpanSelector(span, "DB")).toBe(true);
    expect(matchesSpanSelector(span, "query")).toBe(true);
    expect(matchesSpanSelector(span, "http")).toBe(false);
  });

  it("plain text matches serviceName", () => {
    expect(matchesSpanSelector(span, "db-service")).toBe(true);
    expect(matchesSpanSelector(span, "service")).toBe(true);
  });

  it('span[name="value"] matches exact name', () => {
    expect(matchesSpanSelector(span, 'span[name="db.query"]')).toBe(true);
    expect(matchesSpanSelector(span, 'span[name="db"]')).toBe(false);
  });

  it('span[name~="value"] matches name containing value', () => {
    expect(matchesSpanSelector(span, 'span[name~="db"]')).toBe(true);
    expect(matchesSpanSelector(span, 'span[name~="http"]')).toBe(false);
  });

  it('span[status="error"] matches error spans', () => {
    const errSpan = makeSpan({ hasError: true });
    expect(matchesSpanSelector(errSpan, 'span[status="error"]')).toBe(true);
    expect(matchesSpanSelector(span, 'span[status="error"]')).toBe(false);
    expect(matchesSpanSelector(span, 'span[status="ok"]')).toBe(true);
  });

  it('span[service.name="value"] matches service name', () => {
    expect(matchesSpanSelector(span, 'span[service.name="db-service"]')).toBe(true);
    expect(matchesSpanSelector(span, 'span[service.name="other"]')).toBe(false);
  });

  it("matches attribute value", () => {
    const spanWithAttr = makeSpan({
      attributes: [{ key: "http.method", value: { stringValue: "GET" } }],
    });
    expect(matchesSpanSelector(spanWithAttr, 'span[http.method="GET"]')).toBe(true);
    expect(matchesSpanSelector(spanWithAttr, 'span[http.method="POST"]')).toBe(false);
  });
});

// ── runAssertions ──────────────────────────────────────────────────────────────

describe("runAssertions", () => {
  it("returns skip for all assertions when no traces", () => {
    const results = runAssertions([makeAssertion()], []);
    expect(results).toHaveLength(1);
    expect(results[0].status).toBe("skip");
    expect(results[0].message).toMatch(/No traces/i);
  });

  it("returns skip for disabled assertions", () => {
    const trace = makeTrace([makeSpan()]);
    const results = runAssertions([makeAssertion({ enabled: false })], [trace]);
    expect(results[0].status).toBe("skip");
    expect(results[0].message).toBe("Disabled");
  });

  it("passes when duration < threshold", () => {
    const trace = makeTrace([makeSpan({ durationMs: 50 })]);
    const results = runAssertions([makeAssertion({ property: "duration", operator: "<", expected: "100" })], [trace]);
    expect(results[0].status).toBe("pass");
  });

  it("fails when duration exceeds threshold", () => {
    const trace = makeTrace([makeSpan({ durationMs: 200 })]);
    const results = runAssertions([makeAssertion({ property: "duration", operator: "<", expected: "100" })], [trace]);
    expect(results[0].status).toBe("fail");
    expect(results[0].message).toMatch(/0\/1/);
  });

  it("fails when no spans match the spanFilter", () => {
    const trace = makeTrace([makeSpan({ name: "http.request" })]);
    const results = runAssertions(
      [makeAssertion({ spanFilter: "db.query", property: "duration", operator: "<", expected: "100" })],
      [trace],
    );
    expect(results[0].status).toBe("fail");
    expect(results[0].message).toMatch(/No spans matching/);
  });

  it("checks all matching spans when filter is applied", () => {
    const spans = [
      makeSpan({ spanId: "s1", name: "db.query", durationMs: 30 }),
      makeSpan({ spanId: "s2", name: "db.query", durationMs: 80 }),
      makeSpan({ spanId: "s3", name: "http.request", durationMs: 200 }),
    ];
    const trace = makeTrace(spans);
    const results = runAssertions(
      [makeAssertion({ spanFilter: "db", property: "duration", operator: "<", expected: "100" })],
      [trace],
    );
    expect(results[0].status).toBe("pass");
    expect(results[0].matchedSpans).toBe(2);
    expect(results[0].message).toMatch(/2\/2/);
  });

  it("fails partially when some spans fail", () => {
    const spans = [
      makeSpan({ spanId: "s1", name: "db.query", durationMs: 30 }),
      makeSpan({ spanId: "s2", name: "db.query", durationMs: 200 }),
    ];
    const trace = makeTrace(spans);
    const results = runAssertions(
      [makeAssertion({ spanFilter: "db", property: "duration", operator: "<", expected: "100" })],
      [trace],
    );
    expect(results[0].status).toBe("fail");
    expect(results[0].message).toMatch(/1\/2/);
  });

  it("checks status == error on error spans", () => {
    const trace = makeTrace([makeSpan({ hasError: true })]);
    const results = runAssertions(
      [makeAssertion({ property: "status", operator: "==", expected: "error" })],
      [trace],
    );
    expect(results[0].status).toBe("pass");
  });

  it("checks status != error on ok spans", () => {
    const trace = makeTrace([makeSpan({ hasError: false })]);
    const results = runAssertions(
      [makeAssertion({ property: "status", operator: "!=", expected: "error" })],
      [trace],
    );
    expect(results[0].status).toBe("pass");
  });

  it("checks span.name contains value", () => {
    const trace = makeTrace([makeSpan({ name: "db.query.users" })]);
    const results = runAssertions(
      [makeAssertion({ property: "span.name", operator: "contains", expected: "db" })],
      [trace],
    );
    expect(results[0].status).toBe("pass");
  });

  it("checks exists operator on attribute", () => {
    const trace = makeTrace([
      makeSpan({ attributes: [{ key: "http.method", value: { stringValue: "GET" } }] }),
    ]);
    const results = runAssertions(
      [makeAssertion({ property: "http.method", operator: "exists", expected: "" })],
      [trace],
    );
    expect(results[0].status).toBe("pass");
  });

  it("checks not-exists operator on missing attribute", () => {
    const trace = makeTrace([makeSpan({ attributes: [] })]);
    const results = runAssertions(
      [makeAssertion({ property: "http.method", operator: "not-exists", expected: "" })],
      [trace],
    );
    expect(results[0].status).toBe("pass");
  });

  it("uses most recent trace (first in array)", () => {
    const oldTrace = makeTrace([makeSpan({ durationMs: 9999 })]);
    const newTrace = makeTrace([makeSpan({ durationMs: 50 })]);
    const results = runAssertions(
      [makeAssertion({ property: "duration", operator: "<", expected: "100" })],
      [newTrace, oldTrace],
    );
    expect(results[0].status).toBe("pass");
  });

  it("handles wildcard: all spans duration < threshold", () => {
    const trace = makeTrace([
      makeSpan({ spanId: "s1", name: "http.request", durationMs: 50 }),
      makeSpan({ spanId: "s2", name: "db.query", durationMs: 80 }),
    ]);
    const results = runAssertions(
      [makeAssertion({ spanFilter: "", property: "duration", operator: "<", expected: "200" })],
      [trace],
    );
    expect(results[0].status).toBe("pass");
    expect(results[0].matchedSpans).toBe(2);
  });
});
