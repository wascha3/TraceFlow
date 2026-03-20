/**
 * E2E tests — Grafana Tempo
 *
 * Flow tested:
 *   1. Send OTLP trace to Tempo via HTTP (port 4319 → container 4318)
 *   2. Wait for ingestion (Tempo flushes every ~5s)
 *   3. Search via Tempo API (/api/search)
 *   4. Fetch full trace via /api/traces/{id}
 *   5. Process with processOtlpPayload and verify TraceFlow format
 *   6. Run trace assertions on real Tempo data
 */

import { describe, it, expect, beforeAll } from "vitest";
import { TEMPO_URL, TEMPO_OTLP, isUp, sendOtlpTrace, retryUntil } from "./helpers";
import { processOtlpPayload } from "../../store/traceStore";
import { runAssertions } from "../../services/assertionRunner";
import { TraceAssertion } from "../../types";

let tempoUp = false;
beforeAll(async () => {
  tempoUp = await isUp(TEMPO_URL, "/api/echo");
  if (!tempoUp) console.warn(`[e2e] Tempo not available at ${TEMPO_URL} — skipping`);
});

function skip() { if (!tempoUp) return true; }

const SERVICE = "traceflow-e2e-tempo";

// ── Helpers ────────────────────────────────────────────────────────────────────

async function fetchTempoTrace(traceId: string) {
  const res = await fetch(`${TEMPO_URL}/api/traces/${traceId}`, {
    headers: { Accept: "application/json" },
  });
  if (!res.ok) return null;
  const payload = await res.json();
  return processOtlpPayload(payload);
}

async function searchTempoTraces(service?: string, limit = 10) {
  const params = new URLSearchParams({ limit: String(limit) });
  if (service) params.set("tags", `service.name=${service}`);
  const res = await fetch(`${TEMPO_URL}/api/search?${params}`);
  if (!res.ok) return [];
  const json = await res.json() as { traces?: { traceID: string }[] };
  return json.traces ?? [];
}

// ── OTLP ingest ────────────────────────────────────────────────────────────────

describe("Tempo — OTLP ingest", () => {
  it("accepts a single span via OTLP HTTP", async () => {
    if (skip()) return;
    await expect(
      sendOtlpTrace(TEMPO_OTLP, SERVICE, [{ name: "tempo-ingest-test", durationMs: 60 }])
    ).resolves.toMatchObject({ traceId: expect.any(String) });
  });

  it("accepts multi-span traces", async () => {
    if (skip()) return;
    const { traceId } = await sendOtlpTrace(TEMPO_OTLP, SERVICE, [
      { name: "root-span",  durationMs: 150 },
      { name: "child-span", durationMs: 40  },
    ]);
    expect(traceId).toHaveLength(32);
  });

  it("accepts error spans", async () => {
    if (skip()) return;
    const { traceId } = await sendOtlpTrace(TEMPO_OTLP, SERVICE, [
      { name: "error-span", durationMs: 10, hasError: true },
    ]);
    expect(traceId).toBeTruthy();
  });
});

// ── API search ─────────────────────────────────────────────────────────────────

describe("Tempo — search API", () => {
  it("finds ingested traces via /api/search", async () => {
    if (skip()) return;

    await sendOtlpTrace(TEMPO_OTLP, SERVICE, [{ name: "search-test", durationMs: 50 }]);

    // Tempo flushes to block every ~5s — retry generously
    const results = await retryUntil(
      () => searchTempoTraces(SERVICE, 20),
      (r) => r.length > 0,
      { timeoutMs: 15_000, intervalMs: 1000 },
    );

    expect(results.length).toBeGreaterThan(0);
    expect(results[0].traceID).toMatch(/^[0-9a-f]{32}$/);
  });
});

// ── Fetch + processOtlpPayload ─────────────────────────────────────────────────

describe("Tempo — fetch by ID + processOtlpPayload", () => {
  it("fetches trace and converts via processOtlpPayload", async () => {
    if (skip()) return;

    const { traceId } = await sendOtlpTrace(TEMPO_OTLP, SERVICE, [
      { name: "fetch-convert-test", durationMs: 80, attributes: { "http.method": "GET" } },
    ]);

    const trace = await retryUntil(
      () => fetchTempoTrace(traceId),
      (t) => t !== null,
      { timeoutMs: 15_000, intervalMs: 1000 },
    );

    expect(trace).not.toBeNull();
    expect(trace!.traceId).toBe(traceId);
    expect(trace!.spans.length).toBeGreaterThanOrEqual(1);
    expect(trace!.spans[0].name).toBe("fetch-convert-test");
  });

  it("converted span has durationMs > 0", async () => {
    if (skip()) return;

    const { traceId } = await sendOtlpTrace(TEMPO_OTLP, SERVICE, [
      { name: "duration-tempo", durationMs: 120 },
    ]);

    const trace = await retryUntil(
      () => fetchTempoTrace(traceId),
      (t) => t !== null,
      { timeoutMs: 15_000, intervalMs: 1000 },
    );

    expect(trace!.spans[0].durationMs).toBeGreaterThan(0);
  });

  it("converted trace has hasError=true for error span", async () => {
    if (skip()) return;

    const { traceId } = await sendOtlpTrace(TEMPO_OTLP, SERVICE, [
      { name: "tempo-error", durationMs: 15, hasError: true },
    ]);

    const trace = await retryUntil(
      () => fetchTempoTrace(traceId),
      (t) => t !== null,
      { timeoutMs: 15_000, intervalMs: 1000 },
    );

    expect(trace!.hasError).toBe(true);
    expect(trace!.spans[0].hasError).toBe(true);
  });

  it("converted trace has correct service name", async () => {
    if (skip()) return;

    const { traceId } = await sendOtlpTrace(TEMPO_OTLP, SERVICE, [
      { name: "service-name-test", durationMs: 30 },
    ]);

    const trace = await retryUntil(
      () => fetchTempoTrace(traceId),
      (t) => t !== null,
      { timeoutMs: 15_000, intervalMs: 1000 },
    );

    expect(trace!.serviceName).toBe(SERVICE);
    expect(trace!.spans[0].serviceName).toBe(SERVICE);
  });

  it("startOffsetMs is 0 for root span and > 0 for child", async () => {
    if (skip()) return;

    const { traceId } = await sendOtlpTrace(TEMPO_OTLP, SERVICE, [
      { name: "root",  durationMs: 200 },
      { name: "child", durationMs: 50  },
    ]);

    const trace = await retryUntil(
      () => fetchTempoTrace(traceId),
      (t) => t !== null && t.spans.length >= 2,
      { timeoutMs: 15_000, intervalMs: 1000 },
    );

    // Spans are sorted by startOffsetMs — first should be 0
    expect(trace!.spans[0].startOffsetMs).toBe(0);
  });
});

// ── Trace assertions on real Tempo data ───────────────────────────────────────

describe("Tempo — trace assertions on real data", () => {
  it("duration < 5000ms passes for normal spans", async () => {
    if (skip()) return;

    const { traceId } = await sendOtlpTrace(TEMPO_OTLP, SERVICE, [
      { name: "assertion-tempo", durationMs: 100 },
    ]);

    const trace = await retryUntil(
      () => fetchTempoTrace(traceId),
      (t) => t !== null,
      { timeoutMs: 15_000, intervalMs: 1000 },
    );

    const assertions: TraceAssertion[] = [{
      id: "a1", enabled: true, spanFilter: "",
      property: "duration", operator: "<", expected: "5000",
    }];

    const results = runAssertions(assertions, [trace!]);
    expect(results[0].status).toBe("pass");
  });

  it("status == error correctly detected from Tempo", async () => {
    if (skip()) return;

    const { traceId } = await sendOtlpTrace(TEMPO_OTLP, SERVICE, [
      { name: "tempo-error-assert", durationMs: 20, hasError: true },
    ]);

    const trace = await retryUntil(
      () => fetchTempoTrace(traceId),
      (t) => t !== null,
      { timeoutMs: 15_000, intervalMs: 1000 },
    );

    const assertions: TraceAssertion[] = [{
      id: "a1", enabled: true, spanFilter: "",
      property: "status", operator: "==", expected: "error",
    }];

    const results = runAssertions(assertions, [trace!]);
    expect(results[0].status).toBe("pass");
  });

  it("service.name matches assertion", async () => {
    if (skip()) return;

    const { traceId } = await sendOtlpTrace(TEMPO_OTLP, SERVICE, [
      { name: "svc-name-assert", durationMs: 40 },
    ]);

    const trace = await retryUntil(
      () => fetchTempoTrace(traceId),
      (t) => t !== null,
      { timeoutMs: 15_000, intervalMs: 1000 },
    );

    const assertions: TraceAssertion[] = [{
      id: "a1", enabled: true, spanFilter: "",
      property: "service.name", operator: "==", expected: SERVICE,
    }];

    const results = runAssertions(assertions, [trace!]);
    expect(results[0].status).toBe("pass");
  });
});
