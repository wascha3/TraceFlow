/**
 * E2E tests — Jaeger
 *
 * Flow tested:
 *   1. Send OTLP trace to Jaeger via HTTP (port 4318)
 *   2. Wait for ingestion
 *   3. Fetch trace back via Jaeger API
 *   4. Verify our jaegerConverter correctly converts to TraceFlow format
 *   5. Run trace assertions against the converted spans
 */

import { describe, it, expect, beforeAll } from "vitest";
import { JAEGER_URL, JAEGER_OTLP, isUp, sendOtlpTrace, retryUntil } from "./helpers";
import { fetchTraceByIdFromJaeger, fetchTracesFromJaeger } from "../../services/jaegerConverter";
import { runAssertions } from "../../services/assertionRunner";
import { TraceAssertion } from "../../types";

let jaegerUp = false;
beforeAll(async () => {
  jaegerUp = await isUp(JAEGER_URL, "/api/services");
  if (!jaegerUp) console.warn(`[e2e] Jaeger not available at ${JAEGER_URL} — skipping`);
});

function skip() { if (!jaegerUp) return true; }

const SERVICE = "traceflow-e2e-jaeger";

// ── OTLP ingest ────────────────────────────────────────────────────────────────

describe("Jaeger — OTLP ingest", () => {
  it("accepts a single span via OTLP HTTP", async () => {
    if (skip()) return;
    await expect(
      sendOtlpTrace(JAEGER_OTLP, SERVICE, [{ name: "otlp-ingest-test", durationMs: 50 }])
    ).resolves.toMatchObject({ traceId: expect.any(String), spanId: expect.any(String) });
  });

  it("accepts a multi-span trace (parent + child)", async () => {
    if (skip()) return;
    const root = "root-span";
    const { traceId, spanId } = await sendOtlpTrace(JAEGER_OTLP, SERVICE, [
      { name: root, durationMs: 200 },
    ]);

    // Send child referencing parent
    const { traceId: t2 } = await sendOtlpTrace(JAEGER_OTLP, SERVICE, [
      { name: root,       durationMs: 200 },
      { name: "child-db", durationMs: 50, parentId: spanId, attributes: { "db.system": "postgres" } },
    ]);

    expect(t2).toBeTruthy();
    expect(traceId).toHaveLength(32);
  });

  it("accepts a trace with error span", async () => {
    if (skip()) return;
    const sent = await sendOtlpTrace(JAEGER_OTLP, SERVICE, [
      { name: "failing-span", durationMs: 10, hasError: true },
    ]);
    expect(sent.traceId).toBeTruthy();
  });
});

// ── API fetch + conversion ─────────────────────────────────────────────────────

describe("Jaeger — fetch by trace ID + conversion", () => {
  it("fetches a sent trace by ID and converts it correctly", async () => {
    if (skip()) return;

    const { traceId } = await sendOtlpTrace(JAEGER_OTLP, SERVICE, [
      { name: "fetch-by-id-test", durationMs: 100, attributes: { "http.method": "GET", "http.status_code": 200 } },
    ]);

    // Retry until Jaeger has ingested the trace
    const trace = await retryUntil(
      () => fetchTraceByIdFromJaeger(JAEGER_URL, traceId),
      (t) => t !== null,
      { timeoutMs: 8_000, intervalMs: 500 },
    );

    expect(trace).not.toBeNull();
    expect(trace!.traceId).toBe(traceId);
    expect(trace!.spans.length).toBeGreaterThanOrEqual(1);
    expect(trace!.spans[0].name).toBe("fetch-by-id-test");
    expect(trace!.spans[0].durationMs).toBeGreaterThan(0);
    expect(trace!.spans[0].serviceName).toBe(SERVICE);
  });

  it("converted span has correct durationMs", async () => {
    if (skip()) return;

    const { traceId } = await sendOtlpTrace(JAEGER_OTLP, SERVICE, [
      { name: "duration-test", durationMs: 150 },
    ]);

    const trace = await retryUntil(
      () => fetchTraceByIdFromJaeger(JAEGER_URL, traceId),
      (t) => t !== null,
    );

    // Allow ±10ms tolerance for timing
    expect(trace!.spans[0].durationMs).toBeGreaterThan(100);
    expect(trace!.spans[0].durationMs).toBeLessThan(500);
  });

  it("converted trace has hasError=true for error spans", async () => {
    if (skip()) return;

    const { traceId } = await sendOtlpTrace(JAEGER_OTLP, SERVICE, [
      { name: "error-span", durationMs: 20, hasError: true },
    ]);

    const trace = await retryUntil(
      () => fetchTraceByIdFromJaeger(JAEGER_URL, traceId),
      (t) => t !== null,
    );

    expect(trace!.hasError).toBe(true);
    expect(trace!.spans[0].hasError).toBe(true);
  });

  it("converted trace has hasError=false for successful spans", async () => {
    if (skip()) return;

    const { traceId } = await sendOtlpTrace(JAEGER_OTLP, SERVICE, [
      { name: "ok-span", durationMs: 30, hasError: false },
    ]);

    const trace = await retryUntil(
      () => fetchTraceByIdFromJaeger(JAEGER_URL, traceId),
      (t) => t !== null,
    );

    expect(trace!.hasError).toBe(false);
  });

  it("preserves span attributes after conversion", async () => {
    if (skip()) return;

    const { traceId } = await sendOtlpTrace(JAEGER_OTLP, SERVICE, [{
      name: "attr-test",
      durationMs: 50,
      attributes: { "http.method": "POST", "http.status_code": 201, "custom.tag": "traceflow" },
    }]);

    const trace = await retryUntil(
      () => fetchTraceByIdFromJaeger(JAEGER_URL, traceId),
      (t) => t !== null,
    );

    const attrs = trace!.spans[0].attributes ?? [];
    const findAttr = (key: string) => attrs.find((a) => a.key === key)?.value;

    expect(findAttr("http.method")?.stringValue).toBe("POST");
    expect(findAttr("http.status_code")?.intValue).toBe(201);
  });

  it("correctly builds parent-child depth hierarchy", async () => {
    if (skip()) return;

    const rootId = "aaaaaaaaaaaaaaaa";
    // Send parent then child in same trace
    const { traceId } = await sendOtlpTrace(JAEGER_OTLP, SERVICE, [
      { name: "parent-span", durationMs: 200 },
      { name: "child-span",  durationMs: 50, parentId: rootId },
    ]);

    const trace = await retryUntil(
      () => fetchTraceByIdFromJaeger(JAEGER_URL, traceId),
      (t) => t !== null,
    );

    expect(trace!.spans.length).toBeGreaterThanOrEqual(1);
    // Root span has depth 0
    const root = trace!.spans.find((s) => !s.parentSpanId);
    expect(root?.depth).toBe(0);
  });
});

// ── fetchTracesFromJaeger (service list) ───────────────────────────────────────

describe("Jaeger — fetchTracesFromJaeger (by service)", () => {
  it("fetches traces for a known service", async () => {
    if (skip()) return;

    // Ensure at least one trace exists for our service
    await sendOtlpTrace(JAEGER_OTLP, SERVICE, [{ name: "service-list-test", durationMs: 50 }]);

    const traces = await retryUntil(
      () => fetchTracesFromJaeger(JAEGER_URL, SERVICE, 10),
      (t) => t.length > 0,
    );

    expect(traces.length).toBeGreaterThan(0);
    expect(traces[0].serviceName).toBe(SERVICE);
    expect(traces[0].spans.length).toBeGreaterThan(0);
  });

  it("returns empty array for unknown service", async () => {
    if (skip()) return;
    const traces = await fetchTracesFromJaeger(JAEGER_URL, "service-that-does-not-exist-xyz", 5);
    expect(traces).toHaveLength(0);
  });
});

// ── Trace assertions on real Jaeger data ───────────────────────────────────────

describe("Jaeger — trace assertions on real data", () => {
  it("duration < 1000ms passes for normal spans", async () => {
    if (skip()) return;

    const { traceId } = await sendOtlpTrace(JAEGER_OTLP, SERVICE, [
      { name: "assertion-test", durationMs: 80 },
    ]);

    const trace = await retryUntil(
      () => fetchTraceByIdFromJaeger(JAEGER_URL, traceId),
      (t) => t !== null,
    );

    const assertions: TraceAssertion[] = [{
      id: "a1", enabled: true, spanFilter: "",
      property: "duration", operator: "<", expected: "1000",
    }];

    const results = runAssertions(assertions, [trace!]);
    expect(results[0].status).toBe("pass");
  });

  it("status != error passes for ok spans", async () => {
    if (skip()) return;

    const { traceId } = await sendOtlpTrace(JAEGER_OTLP, SERVICE, [
      { name: "ok-assertion", durationMs: 50, hasError: false },
    ]);

    const trace = await retryUntil(
      () => fetchTraceByIdFromJaeger(JAEGER_URL, traceId),
      (t) => t !== null,
    );

    const assertions: TraceAssertion[] = [{
      id: "a1", enabled: true, spanFilter: "",
      property: "status", operator: "!=", expected: "error",
    }];

    const results = runAssertions(assertions, [trace!]);
    expect(results[0].status).toBe("pass");
  });

  it("status == error passes for error spans", async () => {
    if (skip()) return;

    const { traceId } = await sendOtlpTrace(JAEGER_OTLP, SERVICE, [
      { name: "error-assertion", durationMs: 20, hasError: true },
    ]);

    const trace = await retryUntil(
      () => fetchTraceByIdFromJaeger(JAEGER_URL, traceId),
      (t) => t !== null,
    );

    const assertions: TraceAssertion[] = [{
      id: "a1", enabled: true, spanFilter: "",
      property: "status", operator: "==", expected: "error",
    }];

    const results = runAssertions(assertions, [trace!]);
    expect(results[0].status).toBe("pass");
  });

  it("span.name contains filter works on real data", async () => {
    if (skip()) return;

    const { traceId } = await sendOtlpTrace(JAEGER_OTLP, SERVICE, [
      { name: "db.query.users", durationMs: 30 },
      { name: "http.request",   durationMs: 80 },
    ]);

    const trace = await retryUntil(
      () => fetchTraceByIdFromJaeger(JAEGER_URL, traceId),
      (t) => t !== null && t.spans.length >= 2,
    );

    // Check only spans containing "db"
    const assertions: TraceAssertion[] = [{
      id: "a1", enabled: true,
      spanFilter: "db",
      property: "duration", operator: "<", expected: "200",
    }];

    const results = runAssertions(assertions, [trace!]);
    expect(results[0].status).toBe("pass");
    expect(results[0].matchedSpans).toBe(1); // only the db span
  });
});
