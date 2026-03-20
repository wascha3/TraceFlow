export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE" | "HEAD" | "OPTIONS";

// ── OTLP Trace types ─────────────────────────────────────────────────────────

export interface OtlpAttribute {
  key: string;
  value: { stringValue?: string; intValue?: number; boolValue?: boolean; doubleValue?: number };
}

export interface OtlpSpan {
  traceId: string;
  spanId: string;
  parentSpanId?: string;
  name: string;
  kind: number;
  startTimeUnixNano: string;
  endTimeUnixNano: string;
  attributes?: OtlpAttribute[];
  status?: { code?: number; message?: string };
  events?: { name: string; timeUnixNano: string; attributes?: OtlpAttribute[] }[];
}

export interface TraceSpan extends OtlpSpan {
  serviceName: string;
  durationMs: number;
  startOffsetMs: number;
  depth: number;
  hasError: boolean;
}

export interface Trace {
  id: string;
  traceId: string;
  rootName: string;
  serviceName: string;
  startTime: number;
  durationMs: number;
  spans: TraceSpan[];
  spanCount: number;
  hasError: boolean;
}

export interface KeyValue {
  key: string;
  value: string;
  enabled: boolean;
}

// ── Auth types ────────────────────────────────────────────────────────────────

export type AuthType = "inherit" | "none" | "bearer" | "basic" | "api-key" | "oauth2" | "jwt" | "digest" | "oauth1";

export interface Auth {
  type: AuthType;
  bearer?: { token: string };
  basic?: { username: string; password: string };
  apiKey?: { key: string; value: string; in: "header" | "query" };
  oauth2?: { tokenUrl: string; clientId: string; clientSecret: string; scope: string };
  jwt?: { secret: string; algorithm: "HS256" | "HS384" | "HS512" | "RS256"; payload: string; prefix: string };
  digest?: { username: string; password: string };
  oauth1?: { consumerKey: string; consumerSecret: string; accessToken: string; tokenSecret: string; signatureMethod: "HMAC-SHA1" | "HMAC-SHA256" | "RSA-SHA1" };
}

// ── Trace Assertions ──────────────────────────────────────────────────────────

export type AssertionOperator = "==" | "!=" | "<" | ">" | "<=" | ">=" | "contains" | "not-contains" | "exists" | "not-exists";

export interface TraceAssertion {
  id: string;
  enabled: boolean;
  spanFilter: string;   // "" = all spans, otherwise matches span name (contains)
  property: string;     // "duration" | "status" | "span.name" | "service.name" | or any attribute name
  operator: AssertionOperator;
  expected: string;
}

export interface AssertionResult {
  assertionId: string;
  status: "pass" | "fail" | "skip";
  message: string;
  matchedSpans: number;
}

// ── Request Settings types ─────────────────────────────────────────────────────

export interface RequestSettings {
  httpVersion: "HTTP/1.x" | "HTTP/2";
  sslVerification: boolean;
  followRedirects: boolean;
  followOriginalMethod: boolean;
  followAuthHeader: boolean;
  removeRefererOnRedirect: boolean;
  strictHttpParser: boolean;
  encodeUrl: boolean;
  disableCookieJar: boolean;
  useServerCipherSuite: boolean;
  maxRedirects: number;
  disabledTlsProtocols: string[];
  cipherSuites: string;
}

// ── Scripts types ─────────────────────────────────────────────────────────────

export interface Scripts {
  pre: string;   // JS executed before request
  post: string;  // JS executed after response + traces
}

// ── Request ───────────────────────────────────────────────────────────────────

// ── Response Assertions ───────────────────────────────────────────────────────

export type ResponseAssertionSource = "status" | "statusText" | "duration" | "size" | "header" | "body";

export interface ResponseAssertion {
  id: string;
  enabled: boolean;
  source: ResponseAssertionSource;
  property: string; // header name or JSON dot-path for body (e.g. "user.id")
  operator: AssertionOperator;
  expected: string;
}

export interface ResponseAssertionResult {
  assertionId: string;
  status: "pass" | "fail" | "skip";
  message: string;
  actual: string;
}

// ── Trace Sources ─────────────────────────────────────────────────────────────

export type TraceSourceType = "jaeger" | "tempo";

export interface TraceSource {
  id: string;
  name: string;
  type: TraceSourceType;
  url: string;          // base URL e.g. http://localhost:16686
  enabled: boolean;
  service?: string;     // optional service filter
  limit: number;        // max traces to fetch
}

// ── Collection Runner ─────────────────────────────────────────────────────────

export interface RequestRunResult {
  requestId: string;
  requestName: string;
  method: string;
  url: string;
  status: "pending" | "running" | "pass" | "fail" | "error";
  httpStatus?: number;
  duration?: number;
  error?: string;
  responseAssertionResults?: ResponseAssertionResult[];
  traceAssertionResults?: AssertionResult[];
}

export interface CollectionRunReport {
  collectionId: string;
  collectionName: string;
  startTime: number;
  duration: number;
  results: RequestRunResult[];
  passed: number;
  failed: number;
  errors: number;
}

// ── Request ───────────────────────────────────────────────────────────────────

export interface Request {
  id: string;
  name: string;
  method: HttpMethod;
  url: string;
  headers: KeyValue[];
  params: KeyValue[];
  body: {
    type: "none" | "json" | "form" | "text";
    content: string;
  };
  auth: Auth;
  scripts: Scripts;
  settings?: RequestSettings;
  assertions?: TraceAssertion[];
  responseAssertions?: ResponseAssertion[];
}

// ── Collection ────────────────────────────────────────────────────────────────

export interface Collection {
  id: string;
  name: string;
  requests: Request[];
  auth?: Auth;          // inherited by all requests
  variables?: KeyValue[]; // collection-level variables
}

// ── Environment ───────────────────────────────────────────────────────────────

export interface EnvVariable {
  key: string;
  value: string;
  enabled: boolean;
  secret: boolean;
}

export interface Environment {
  id: string;
  name: string;
  variables: EnvVariable[];
}

export interface ResponseData {
  status: number;
  statusText: string;
  headers: Record<string, string>;
  body: string;
  duration: number;
  size: number;
}
