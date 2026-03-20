// ── Service URLs (overridable via env vars) ────────────────────────────────────

export const HTTPBIN_URL  = process.env.HTTPBIN_URL  ?? "http://localhost:8080";
export const JAEGER_URL   = process.env.JAEGER_URL   ?? "http://localhost:16686";
export const JAEGER_OTLP  = process.env.JAEGER_OTLP  ?? "http://localhost:4318";
export const TEMPO_URL    = process.env.TEMPO_URL    ?? "http://localhost:3200";
export const TEMPO_OTLP   = process.env.TEMPO_OTLP   ?? "http://localhost:4319";

// ── Service availability check ─────────────────────────────────────────────────

export async function isUp(url: string, path = "/"): Promise<boolean> {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 3000);
    await fetch(`${url}${path}`, { signal: ctrl.signal });
    clearTimeout(timer);
    return true;
  } catch {
    return false;
  }
}

// ── OTLP trace sender ──────────────────────────────────────────────────────────

function randomHex(bytes: number): string {
  const arr = new Uint8Array(bytes);
  crypto.getRandomValues(arr);
  return Array.from(arr).map((b) => b.toString(16).padStart(2, "0")).join("");
}

export interface SentTrace {
  traceId: string;
  spanId:  string;
  childSpanId?: string;
}

export interface SpanDef {
  name:        string;
  durationMs?: number;
  hasError?:   boolean;
  parentId?:   string;
  attributes?: Record<string, string | number | boolean>;
}

export async function sendOtlpTrace(
  otlpUrl: string,
  serviceName: string,
  spans: SpanDef[],
): Promise<SentTrace> {
  const traceId = randomHex(16);
  const nowNs   = BigInt(Date.now()) * 1_000_000n;

  const builtSpans = spans.map((def, i) => {
    const spanId  = randomHex(8);
    const durMs   = def.durationMs ?? 100;
    const start   = nowNs + BigInt(i * 10) * 1_000_000n;
    const end     = start + BigInt(durMs) * 1_000_000n;

    const attributes = [
      { key: "traceflow.test",  value: { boolValue: true } },
      { key: "test.span.index", value: { intValue: i } },
      ...Object.entries(def.attributes ?? {}).map(([k, v]) => ({
        key: k,
        value: typeof v === "boolean"
          ? { boolValue: v }
          : typeof v === "number"
            ? { intValue: v }
            : { stringValue: String(v) },
      })),
    ];

    return {
      _spanId: spanId,
      span: {
        traceId,
        spanId,
        parentSpanId: def.parentId,
        name: def.name,
        kind: 2,
        startTimeUnixNano: start.toString(),
        endTimeUnixNano:   end.toString(),
        status: { code: def.hasError ? 2 : 1, message: def.hasError ? "ERROR" : "OK" },
        attributes,
      },
    };
  });

  const payload = {
    resourceSpans: [{
      resource: {
        attributes: [
          { key: "service.name", value: { stringValue: serviceName } },
          { key: "service.version", value: { stringValue: "e2e-test" } },
        ],
      },
      scopeSpans: [{ spans: builtSpans.map((s) => s.span) }],
    }],
  };

  const res = await fetch(`${otlpUrl}/v1/traces`, {
    method:  "POST",
    headers: { "Content-Type": "application/json" },
    body:    JSON.stringify(payload),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`OTLP send failed: ${res.status} ${body}`);
  }

  return {
    traceId,
    spanId:      builtSpans[0]._spanId,
    childSpanId: builtSpans[1]?._spanId,
  };
}

// ── Retry helper ───────────────────────────────────────────────────────────────

export async function retryUntil<T>(
  fn: () => Promise<T>,
  predicate: (val: T) => boolean,
  { timeoutMs = 10_000, intervalMs = 500 } = {},
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  let last: T;
  while (Date.now() < deadline) {
    last = await fn();
    if (predicate(last!)) return last!;
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  throw new Error(`retryUntil timed out after ${timeoutMs}ms`);
}
