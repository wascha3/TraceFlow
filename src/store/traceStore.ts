import { create } from "zustand";
import { listen } from "@tauri-apps/api/event";
import { Trace, TraceSpan, OtlpSpan, OtlpAttribute, TraceSource } from "../types";
import { useConsoleStore } from "./consoleStore";
import { fetchTracesFromJaeger } from "../services/jaegerConverter";

function parseNano(nano: string | number): number {
  return Number(BigInt(nano) / BigInt(1_000_000));
}

function getAttrString(attrs: OtlpAttribute[] | undefined, key: string): string | undefined {
  return attrs?.find((a) => a.key === key)?.value?.stringValue;
}

export function processOtlpPayload(payload: unknown): Trace | null {
  try {
    const data = payload as { resourceSpans?: unknown[] };
    if (!data.resourceSpans?.length) return null;

    const allSpans: TraceSpan[] = [];
    let traceId = "";
    let serviceName = "unknown";

    for (const rs of data.resourceSpans as Array<Record<string, unknown>>) {
      const resource = rs.resource as { attributes?: OtlpAttribute[] } | undefined;
      const svcName = getAttrString(resource?.attributes, "service.name") ?? "unknown";

      for (const ss of (rs.scopeSpans ?? rs.instrumentationLibrarySpans ?? []) as Array<Record<string, unknown>>) {
        for (const span of (ss.spans ?? []) as OtlpSpan[]) {
          if (!traceId) { traceId = span.traceId; serviceName = svcName; }
          allSpans.push({
            ...span,
            serviceName: svcName,
            durationMs: parseNano(span.endTimeUnixNano) - parseNano(span.startTimeUnixNano),
            startOffsetMs: 0,
            depth: 0,
            hasError: (span.status?.code ?? 0) === 2,
          });
        }
      }
    }

    if (!allSpans.length) return null;

    const minStart = Math.min(...allSpans.map((s) => parseNano(s.startTimeUnixNano)));
    const spanMap = new Map(allSpans.map((s) => [s.spanId, s]));

    const getDepth = (span: TraceSpan): number => {
      if (!span.parentSpanId || !spanMap.has(span.parentSpanId)) return 0;
      return 1 + getDepth(spanMap.get(span.parentSpanId)!);
    };

    for (const span of allSpans) {
      span.startOffsetMs = parseNano(span.startTimeUnixNano) - minStart;
      span.depth = getDepth(span);
    }

    allSpans.sort((a, b) => parseNano(a.startTimeUnixNano) - parseNano(b.startTimeUnixNano));

    const totalDuration = Math.max(...allSpans.map((s) => s.startOffsetMs + s.durationMs));
    const rootSpan = allSpans.find((s) => !s.parentSpanId) ?? allSpans[0];

    return {
      id: crypto.randomUUID(),
      traceId,
      rootName: rootSpan.name,
      serviceName,
      startTime: minStart,
      durationMs: totalDuration,
      spans: allSpans,
      spanCount: allSpans.length,
      hasError: allSpans.some((s) => s.hasError),
    };
  } catch (e) {
    console.error("[TraceFlow] Failed to process OTLP payload:", e);
    return null;
  }
}

// ── Tempo fetcher ─────────────────────────────────────────────────────────────

async function fetchTracesFromTempo(baseUrl: string, service?: string, limit = 20): Promise<Trace[]> {
  const trimmed = baseUrl.replace(/\/$/, "");
  const traces: Trace[] = [];

  try {
    // Search for trace IDs
    const searchParams = new URLSearchParams({ limit: String(limit) });
    if (service) searchParams.set("tags", `service.name=${service}`);

    const searchRes = await fetch(`${trimmed}/api/search?${searchParams}`);
    if (!searchRes.ok) throw new Error(`Tempo search failed: ${searchRes.status}`);
    const searchJson = await searchRes.json() as { traces?: { traceID: string }[] };

    const traceIds = (searchJson.traces ?? []).map((t) => t.traceID).slice(0, limit);

    // Fetch each trace (OTLP JSON format)
    for (const id of traceIds) {
      const r = await fetch(`${trimmed}/api/traces/${id}`, {
        headers: { Accept: "application/json" },
      });
      if (!r.ok) continue;
      const payload = await r.json();
      const trace = processOtlpPayload(payload);
      if (trace) traces.push(trace);
    }
  } catch (e) {
    console.error("[TraceFlow] Tempo fetch error:", e);
    throw e;
  }

  return traces;
}

// ── Store ─────────────────────────────────────────────────────────────────────

interface TraceStore {
  traces: Trace[];
  selectedTrace: Trace | null;
  selectedSpan: TraceSpan | null;
  listening: boolean;
  sources: TraceSource[];
  syncingSourceId: string | null;
  setSelectedTrace: (t: Trace | null) => void;
  setSelectedSpan: (s: TraceSpan | null) => void;
  clearTraces: () => void;
  startListening: () => void;
  addSource: (source: Omit<TraceSource, "id">) => void;
  updateSource: (id: string, patch: Partial<TraceSource>) => void;
  removeSource: (id: string) => void;
  syncSource: (id: string) => Promise<void>;
}

function addTraces(existing: Trace[], incoming: Trace[]): Trace[] {
  const seen = new Set(existing.map((t) => t.traceId));
  const newOnes = incoming.filter((t) => !seen.has(t.traceId));
  return [...newOnes, ...existing].slice(0, 200);
}

export const useTraceStore = create<TraceStore>((set, get) => ({
  traces: [],
  selectedTrace: null,
  selectedSpan: null,
  listening: false,
  sources: [],
  syncingSourceId: null,

  setSelectedTrace: (t) => set({ selectedTrace: t, selectedSpan: null }),
  setSelectedSpan: (s) => set({ selectedSpan: s }),
  clearTraces: () => set({ traces: [], selectedTrace: null, selectedSpan: null }),

  startListening: () => {
    if (get().listening) return;
    set({ listening: true });

    listen<unknown>("otlp-traces", (event) => {
      const trace = processOtlpPayload(event.payload);
      if (!trace) return;
      useConsoleStore.getState().log("trace",
        `⬡ Trace received (OTLP): ${trace.rootName} · ${trace.durationMs}ms · ${trace.spanCount} spans`,
        `traceId: ${trace.traceId}`
      );
      set((s) => ({
        traces: addTraces(s.traces, [trace]),
        selectedTrace: trace,
      }));
    });
  },

  addSource: (source) => set((s) => ({
    sources: [...s.sources, { ...source, id: crypto.randomUUID() }],
  })),

  updateSource: (id, patch) => set((s) => ({
    sources: s.sources.map((src) => src.id === id ? { ...src, ...patch } : src),
  })),

  removeSource: (id) => set((s) => ({
    sources: s.sources.filter((src) => src.id !== id),
  })),

  syncSource: async (id) => {
    const source = get().sources.find((s) => s.id === id);
    if (!source || !source.enabled) return;

    set({ syncingSourceId: id });
    const log = useConsoleStore.getState().log;

    try {
      let fetched: Trace[] = [];

      if (source.type === "jaeger") {
        fetched = await fetchTracesFromJaeger(source.url, source.service, source.limit);
        log("trace", `⬡ Jaeger sync: ${fetched.length} trace(s) from ${source.name}`, source.url);
      } else if (source.type === "tempo") {
        fetched = await fetchTracesFromTempo(source.url, source.service, source.limit);
        log("trace", `⬡ Tempo sync: ${fetched.length} trace(s) from ${source.name}`, source.url);
      }

      if (fetched.length > 0) {
        set((s) => ({
          traces: addTraces(s.traces, fetched),
          selectedTrace: fetched[0],
        }));
      }
    } catch (e) {
      log("error", `✕ Sync failed: ${source.name}`, e instanceof Error ? e.message : String(e));
    } finally {
      set({ syncingSourceId: null });
    }
  },
}));
