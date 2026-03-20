/**
 * Lightweight OTLP HTTP receiver for CLI mode
 * Listens on a port, captures incoming traces, stores in memory
 * (reimplements processOtlpPayload without any Tauri dependency)
 */

import { createServer, IncomingMessage, ServerResponse, Server } from "http";
import type { Trace, TraceSpan, OtlpSpan, OtlpAttribute } from "./types.js";

function parseNano(nano: string | number): number {
  return Number(BigInt(nano) / 1_000_000n);
}

function getAttrString(attrs: OtlpAttribute[] | undefined, key: string): string | undefined {
  return attrs?.find((a) => a.key === key)?.value?.stringValue;
}

function processOtlpPayload(payload: unknown): Trace | null {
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
            durationMs:    parseNano(span.endTimeUnixNano) - parseNano(span.startTimeUnixNano),
            startOffsetMs: 0,
            depth:         0,
            hasError:      (span.status?.code ?? 0) === 2,
          });
        }
      }
    }

    if (!allSpans.length) return null;

    const minStart  = Math.min(...allSpans.map((s) => parseNano(s.startTimeUnixNano)));
    const spanMap   = new Map(allSpans.map((s) => [s.spanId, s]));
    const getDepth  = (s: TraceSpan): number =>
      !s.parentSpanId || !spanMap.has(s.parentSpanId) ? 0 : 1 + getDepth(spanMap.get(s.parentSpanId)!);

    for (const span of allSpans) {
      span.startOffsetMs = parseNano(span.startTimeUnixNano) - minStart;
      span.depth         = getDepth(span);
    }

    allSpans.sort((a, b) => parseNano(a.startTimeUnixNano) - parseNano(b.startTimeUnixNano));

    const totalDuration = Math.max(...allSpans.map((s) => s.startOffsetMs + s.durationMs));
    const rootSpan      = allSpans.find((s) => !s.parentSpanId) ?? allSpans[0];

    return {
      id:          crypto.randomUUID(),
      traceId,
      rootName:    rootSpan.name,
      serviceName,
      startTime:   minStart,
      durationMs:  totalDuration,
      spans:        allSpans,
      spanCount:   allSpans.length,
      hasError:    allSpans.some((s) => s.hasError),
    };
  } catch {
    return null;
  }
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end",  () => resolve(Buffer.concat(chunks).toString("utf-8")));
    req.on("error", reject);
  });
}

export class OtlpServer {
  private server: Server;
  private traces: Trace[] = [];
  private port: number;

  constructor(port = 4318) {
    this.port = port;
    this.server = createServer(async (req: IncomingMessage, res: ServerResponse) => {
      if (req.method === "POST" && req.url === "/v1/traces") {
        try {
          const body    = await readBody(req);
          const payload = JSON.parse(body);
          const trace   = processOtlpPayload(payload);
          if (trace) this.traces.unshift(trace);
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end("{}");
        } catch {
          res.writeHead(400);
          res.end();
        }
      } else {
        res.writeHead(404);
        res.end();
      }
    });
  }

  start(): Promise<void> {
    return new Promise((resolve) => this.server.listen(this.port, resolve));
  }

  stop(): Promise<void> {
    return new Promise((resolve) => this.server.close(() => resolve()));
  }

  getTraces(): Trace[] { return this.traces; }
  clearTraces(): void  { this.traces = []; }
}
