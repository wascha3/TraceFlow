import { Trace, TraceSpan, OtlpAttribute } from "../types";

// ── Jaeger API types ──────────────────────────────────────────────────────────

interface JaegerTag {
  key: string;
  type: "string" | "int64" | "float64" | "bool" | "binary";
  value: unknown;
}

interface JaegerRef {
  refType: "CHILD_OF" | "FOLLOWS_FROM";
  traceID: string;
  spanID: string;
}

interface JaegerSpan {
  traceID: string;
  spanID: string;
  operationName: string;
  references: JaegerRef[];
  startTime: number;   // microseconds
  duration: number;    // microseconds
  tags: JaegerTag[];
  logs: unknown[];
  processID: string;
  warnings?: string[];
}

interface JaegerProcess {
  serviceName: string;
  tags: JaegerTag[];
}

interface JaegerTrace {
  traceID: string;
  spans: JaegerSpan[];
  processes: Record<string, JaegerProcess>;
  warnings?: string[];
}

interface JaegerApiResponse {
  data: JaegerTrace[];
  total?: number;
  errors?: unknown;
}

// ── Converters ────────────────────────────────────────────────────────────────

function tagToAttribute(tag: JaegerTag): OtlpAttribute {
  const value: OtlpAttribute["value"] = {};
  switch (tag.type) {
    case "string":  value.stringValue = String(tag.value); break;
    case "int64":   value.intValue = Number(tag.value); break;
    case "float64": value.doubleValue = Number(tag.value); break;
    case "bool":    value.boolValue = Boolean(tag.value); break;
    default:        value.stringValue = String(tag.value);
  }
  return { key: tag.key, value };
}

function convertJaegerTrace(jt: JaegerTrace): Trace | null {
  if (!jt.spans?.length) return null;

  const allSpans: TraceSpan[] = [];
  const minStartUs = Math.min(...jt.spans.map((s) => s.startTime));

  // Build parent map from references
  const parentMap = new Map<string, string>();
  for (const span of jt.spans) {
    const childOf = span.references?.find((r) => r.refType === "CHILD_OF");
    if (childOf?.spanID) parentMap.set(span.spanID, childOf.spanID);
  }

  const spanMap = new Map<string, TraceSpan>();
  const getDepth = (spanId: string, visited = new Set<string>()): number => {
    if (visited.has(spanId)) return 0;
    const parentId = parentMap.get(spanId);
    if (!parentId || !spanMap.has(parentId)) return 0;
    visited.add(spanId);
    return 1 + getDepth(parentId, visited);
  };

  for (const span of jt.spans) {
    const proc = jt.processes[span.processID] ?? { serviceName: "unknown", tags: [] };
    const startMs = span.startTime / 1000;
    const durationMs = span.duration / 1000;
    const startNano = String(span.startTime * 1000); // µs → ns
    const endNano   = String((span.startTime + span.duration) * 1000);

    const attributes: OtlpAttribute[] = span.tags.map(tagToAttribute);
    // Add service process tags as attributes too
    for (const tag of proc.tags) attributes.push(tagToAttribute(tag));

    const hasError = span.tags.some(
      (t) => (t.key === "error" && t.value === true) || (t.key === "otel.status_code" && t.value === "ERROR")
    );

    const ts: TraceSpan = {
      traceId: jt.traceID,
      spanId: span.spanID,
      parentSpanId: parentMap.get(span.spanID),
      name: span.operationName,
      kind: 0,
      startTimeUnixNano: startNano,
      endTimeUnixNano: endNano,
      attributes,
      status: hasError ? { code: 2 } : { code: 1 },
      events: [],
      serviceName: proc.serviceName,
      durationMs,
      startOffsetMs: startMs - minStartUs / 1000,
      depth: 0,
      hasError,
    };

    allSpans.push(ts);
    spanMap.set(span.spanID, ts);
  }

  // Compute depths now that spanMap is populated
  for (const span of allSpans) {
    span.depth = getDepth(span.spanId);
  }

  allSpans.sort((a, b) => a.startOffsetMs - b.startOffsetMs);

  const totalDuration = Math.max(...allSpans.map((s) => s.startOffsetMs + s.durationMs));
  const rootSpan = allSpans.find((s) => !s.parentSpanId) ?? allSpans[0];
  const serviceName = jt.processes[jt.spans[0]?.processID]?.serviceName ?? "unknown";

  return {
    id: crypto.randomUUID(),
    traceId: jt.traceID,
    rootName: rootSpan.name,
    serviceName,
    startTime: minStartUs / 1000,
    durationMs: totalDuration,
    spans: allSpans,
    spanCount: allSpans.length,
    hasError: allSpans.some((s) => s.hasError),
  };
}

// ── Public API ────────────────────────────────────────────────────────────────

export async function fetchTracesFromJaeger(
  baseUrl: string,
  service?: string,
  limit = 20,
): Promise<Trace[]> {
  const trimmed = baseUrl.replace(/\/$/, "");

  // If service not specified, try to get services list first
  let services: string[] = [];
  if (!service) {
    const r = await fetch(`${trimmed}/api/services`);
    if (r.ok) {
      const json = await r.json() as { data?: string[] };
      services = (json.data ?? []).filter((s: string) => s !== "jaeger-query");
    }
  } else {
    services = [service];
  }

  const traces: Trace[] = [];
  for (const svc of services.slice(0, 5)) { // max 5 services
    const url = `${trimmed}/api/traces?service=${encodeURIComponent(svc)}&limit=${limit}`;
    const r = await fetch(url);
    if (!r.ok) continue;
    const json = await r.json() as JaegerApiResponse;
    for (const jt of (json.data ?? [])) {
      const t = convertJaegerTrace(jt);
      if (t) traces.push(t);
    }
  }

  return traces;
}

export async function fetchTraceByIdFromJaeger(baseUrl: string, traceId: string): Promise<Trace | null> {
  const trimmed = baseUrl.replace(/\/$/, "");
  const r = await fetch(`${trimmed}/api/traces/${traceId}`);
  if (!r.ok) return null;
  const json = await r.json() as JaegerApiResponse;
  const jt = json.data?.[0];
  return jt ? convertJaegerTrace(jt) : null;
}
