// Re-export shared types from src (no Tauri imports there)
export type {
  Collection, Request, ResponseData,
  TraceAssertion, ResponseAssertion,
  AssertionResult, ResponseAssertionResult,
  RequestRunResult, CollectionRunReport,
  Trace, TraceSpan, OtlpAttribute,
  Auth, KeyValue,
} from "../src/types/index.js";

export interface CliOptions {
  workspace:   string;
  collection?: string;
  env?:        string;
  vars:        Record<string, string>;
  jaeger?:     string;
  tempo?:      string;
  otlpPort:    number;
  reporter:    "pretty" | "json" | "html" | "all";
  output?:     string;
  traceWaitMs: number;
  bail:        boolean;
}

export interface ReportResult {
  collectionName: string;
  startTime:      number;
  duration:       number;
  passed:         number;
  failed:         number;
  errors:         number;
  total:          number;
  results:        RequestRunResult[];
}
