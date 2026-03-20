import axios from "axios";
import {
  Collection, Request, ResponseData,
  RequestRunResult, CollectionRunReport,
  TraceAssertion,
} from "../types";
import { runAssertions } from "./assertionRunner";
import { runResponseAssertions } from "./responseAssertionRunner";
import { useTraceStore } from "../store/traceStore";

// ── Auth helper ───────────────────────────────────────────────────────────────

function applyAuth(headers: Record<string, string>, params: Record<string, string>, req: Request, resolve: (s: string) => string) {
  const auth = req.auth;
  if (!auth) return;
  if (auth.type === "bearer" && auth.bearer?.token) {
    headers["Authorization"] = `Bearer ${resolve(auth.bearer.token)}`;
  } else if (auth.type === "basic" && auth.basic) {
    const b64 = btoa(`${resolve(auth.basic.username)}:${resolve(auth.basic.password ?? "")}`);
    headers["Authorization"] = `Basic ${b64}`;
  } else if (auth.type === "api-key" && auth.apiKey) {
    if (auth.apiKey.in === "header") {
      headers[auth.apiKey.key] = resolve(auth.apiKey.value);
    } else {
      params[auth.apiKey.key] = resolve(auth.apiKey.value);
    }
  }
}

// ── Single request execution ───────────────────────────────────────────────────

async function executeRequest(req: Request, resolve: (s: string) => string): Promise<{
  response?: ResponseData;
  error?: string;
  duration: number;
}> {
  const start = Date.now();
  try {
    const url = resolve(req.url);
    if (!url) return { duration: 0, error: "No URL configured" };

    const headers: Record<string, string> = {};
    const params: Record<string, string> = {};

    for (const h of req.headers) {
      if (h.enabled && h.key) headers[resolve(h.key)] = resolve(h.value);
    }
    for (const p of req.params) {
      if (p.enabled && p.key) params[resolve(p.key)] = resolve(p.value);
    }

    applyAuth(headers, params, req, resolve);

    let data: unknown = undefined;
    if (req.body.type === "json" && req.body.content) {
      try { data = JSON.parse(resolve(req.body.content)); } catch { data = resolve(req.body.content); }
      headers["Content-Type"] = "application/json";
    } else if (req.body.type === "text" && req.body.content) {
      data = resolve(req.body.content);
    }

    const res = await axios.request({
      method: req.method,
      url,
      headers,
      params,
      data,
      validateStatus: () => true,
      transformResponse: [(d) => d],
      timeout: 30_000,
    });

    const duration = Date.now() - start;
    const body = typeof res.data === "string" ? res.data : JSON.stringify(res.data);

    return {
      response: {
        status: res.status,
        statusText: res.statusText,
        headers: res.headers as Record<string, string>,
        body,
        duration,
        size: new Blob([body]).size,
      },
      duration,
    };
  } catch (err) {
    return {
      duration: Date.now() - start,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

// ── Collection runner ─────────────────────────────────────────────────────────

export async function runCollection(
  collection: Collection,
  resolve: (s: string) => string,
  onProgress: (result: RequestRunResult) => void,
  traceWaitMs = 1500,
): Promise<CollectionRunReport> {
  const startTime = Date.now();
  const results: RequestRunResult[] = [];

  for (const req of collection.requests) {
    // Mark as running
    const running: RequestRunResult = {
      requestId: req.id,
      requestName: req.name,
      method: req.method,
      url: resolve(req.url) || req.url,
      status: "running",
    };
    onProgress(running);

    const { response, error, duration } = await executeRequest(req, resolve);

    if (error || !response) {
      const result: RequestRunResult = {
        ...running,
        status: "error",
        duration,
        error,
      };
      results.push(result);
      onProgress(result);
      continue;
    }

    // Run response assertions immediately
    const responseAssertionResults = req.responseAssertions?.length
      ? runResponseAssertions(req.responseAssertions.filter((a) => a.enabled), response)
      : [];

    // Wait for traces then run trace assertions
    let traceAssertionResults: ReturnType<typeof runAssertions> = [];
    if (req.assertions?.length) {
      await new Promise((r) => setTimeout(r, traceWaitMs));
      const traces = useTraceStore.getState().traces;
      traceAssertionResults = runAssertions(req.assertions as TraceAssertion[], traces);
    }

    // Determine overall status
    const allResults = [...responseAssertionResults, ...traceAssertionResults];
    const hasFail = allResults.some((r) => r.status === "fail");
    const overallStatus = hasFail ? "fail" : "pass";

    const result: RequestRunResult = {
      ...running,
      status: overallStatus,
      httpStatus: response.status,
      duration,
      responseAssertionResults,
      traceAssertionResults,
    };

    results.push(result);
    onProgress(result);

    // Small delay between requests
    await new Promise((r) => setTimeout(r, 200));
  }

  const totalDuration = Date.now() - startTime;
  const passed = results.filter((r) => r.status === "pass").length;
  const failed = results.filter((r) => r.status === "fail").length;
  const errors = results.filter((r) => r.status === "error").length;

  return {
    collectionId: collection.id,
    collectionName: collection.name,
    startTime,
    duration: totalDuration,
    results,
    passed,
    failed,
    errors,
  };
}
