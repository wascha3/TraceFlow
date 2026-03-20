import { useState, useEffect, useCallback } from "react";
import { useRequestStore } from "../../store/requestStore";
import { useEnvStore } from "../../store/envStore";
import { useTraceStore } from "../../store/traceStore";
import { HttpMethod, KeyValue, Auth, AuthType, RequestSettings, TraceAssertion, AssertionResult, ResponseAssertion, ResponseAssertionResult, ResponseAssertionSource } from "../../types";
import { runAssertions } from "../../services/assertionRunner";
import { runResponseAssertions } from "../../services/responseAssertionRunner";
import { Send, Save } from "lucide-react";
import axios from "axios";
import { useConsoleStore } from "../../store/consoleStore";

const METHODS: HttpMethod[] = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"];

const METHOD_BG: Record<string, string> = {
  GET: "bg-emerald-500/20 text-emerald-400 border-emerald-500/30",
  POST: "bg-amber-500/20 text-amber-400 border-amber-500/30",
  PUT: "bg-blue-500/20 text-blue-400 border-blue-500/30",
  PATCH: "bg-purple-500/20 text-purple-400 border-purple-500/30",
  DELETE: "bg-red-500/20 text-red-400 border-red-500/30",
  HEAD: "bg-slate-500/20 text-slate-400 border-slate-500/30",
  OPTIONS: "bg-slate-500/20 text-slate-400 border-slate-500/30",
};

const TABS = ["Params", "Headers", "Body", "Auth", "Scripts", "Assertions", "Settings"] as const;

const DEFAULT_SETTINGS: RequestSettings = {
  httpVersion: "HTTP/1.x",
  sslVerification: true,
  followRedirects: true,
  followOriginalMethod: false,
  followAuthHeader: false,
  removeRefererOnRedirect: false,
  strictHttpParser: false,
  encodeUrl: true,
  disableCookieJar: false,
  useServerCipherSuite: false,
  maxRedirects: 10,
  disabledTlsProtocols: [],
  cipherSuites: "",
};
type Tab = typeof TABS[number];

function KVTable({ rows, onChange }: {
  rows: KeyValue[];
  onChange: (rows: KeyValue[]) => void;
}) {
  const update = (i: number, field: keyof KeyValue, value: string | boolean) => {
    const next = rows.map((r, idx) => idx === i ? { ...r, [field]: value } : r);
    const last = next[next.length - 1];
    if (last && (last.key || last.value)) next.push({ key: "", value: "", enabled: true });
    onChange(next);
  };

  const remove = (i: number) => onChange(rows.filter((_, idx) => idx !== i));

  return (
    <div className="text-sm">
      <div className="grid grid-cols-[20px_1fr_1fr_20px] gap-1 px-3 py-1 text-xs text-slate-500 uppercase tracking-wide">
        <span />
        <span>Key</span>
        <span>Value</span>
        <span />
      </div>
      {rows.map((row, i) => (
        <div key={i} className="grid grid-cols-[20px_1fr_1fr_20px] gap-1 px-3 py-0.5 items-center group">
          <input
            type="checkbox"
            checked={row.enabled}
            onChange={(e) => update(i, "enabled", e.target.checked)}
            className="accent-violet-500"
          />
          <input
            value={row.key}
            onChange={(e) => update(i, "key", e.target.value)}
            placeholder="Key"
            className="bg-transparent border-b border-transparent focus:border-[#3a3d4e] outline-none text-slate-300 placeholder-slate-600 py-0.5"
          />
          <input
            value={row.value}
            onChange={(e) => update(i, "value", e.target.value)}
            placeholder="Value"
            className="bg-transparent border-b border-transparent focus:border-[#3a3d4e] outline-none text-slate-300 placeholder-slate-600 py-0.5"
          />
          <button
            onClick={() => remove(i)}
            className="opacity-0 group-hover:opacity-100 text-slate-600 hover:text-red-400 text-xs"
          >
            ×
          </button>
        </div>
      ))}
    </div>
  );
}

const AUTH_LABELS: Record<AuthType, string> = {
  inherit: "Inherit auth from parent",
  none: "No Auth",
  bearer: "Bearer Token",
  basic: "Basic Auth",
  "api-key": "API Key",
  oauth2: "OAuth 2.0",
  jwt: "JWT Bearer",
  digest: "Digest Auth",
  oauth1: "OAuth 1.0",
};

function AuthInput({ label, value, onChange, placeholder, type = "text", mono = false }: {
  label: string; value: string; onChange: (v: string) => void; placeholder?: string; type?: string; mono?: boolean;
}) {
  return (
    <div>
      <label className="text-xs text-slate-500">{label}</label>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={`w-full bg-[#1a1d27] border border-[#2a2d3e] rounded-lg px-3 py-2 text-sm text-slate-300 outline-none focus:border-violet-500/50 mt-1 ${mono ? "font-mono" : ""}`}
      />
    </div>
  );
}

function AuthSelect({ label, value, options, onChange }: {
  label: string; value: string; options: string[]; onChange: (v: string) => void;
}) {
  return (
    <div>
      <label className="text-xs text-slate-500">{label}</label>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full bg-[#1a1d27] border border-[#2a2d3e] rounded-lg px-3 py-2 text-sm text-slate-300 outline-none focus:border-violet-500/50 mt-1"
      >
        {options.map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
    </div>
  );
}

function AuthPanel({ auth, onChange }: { auth: Auth; onChange: (a: Auth) => void }) {
  const AUTH_TYPES: AuthType[] = ["inherit", "none", "bearer", "basic", "api-key", "oauth2", "jwt", "digest", "oauth1"];

  const set = (section: keyof Auth, key: string, value: string) => {
    const prev = (auth[section] as Record<string, unknown>) ?? {};
    onChange({ ...auth, [section]: { ...prev, [key]: value } });
  };

  return (
    <div className="px-4 space-y-4">
      {/* Type selector */}
      <div className="flex gap-1.5 flex-wrap">
        {AUTH_TYPES.map((t) => (
          <button
            key={t}
            onClick={() => onChange({ ...auth, type: t })}
            className={`px-2.5 py-1 rounded text-xs font-medium border transition-colors ${
              auth.type === t
                ? "bg-violet-600/20 border-violet-500/50 text-violet-400"
                : "border-[#2a2d3e] text-slate-500 hover:text-slate-300"
            }`}
          >
            {AUTH_LABELS[t]}
          </button>
        ))}
      </div>

      {auth.type === "inherit" && (
        <p className="text-xs text-slate-500">Auth will be inherited from the parent collection.</p>
      )}

      {auth.type === "none" && (
        <p className="text-xs text-slate-600">No authentication will be sent with this request.</p>
      )}

      {auth.type === "bearer" && (
        <div className="space-y-2">
          <AuthInput label="Token" value={auth.bearer?.token ?? ""} onChange={(v) => set("bearer", "token", v)} placeholder="Bearer token..." mono />
          <p className="text-xs text-slate-600">Sent as: <code className="text-violet-400">Authorization: Bearer &lt;token&gt;</code></p>
        </div>
      )}

      {auth.type === "basic" && (
        <div className="space-y-2">
          <AuthInput label="Username" value={auth.basic?.username ?? ""} onChange={(v) => set("basic", "username", v)} placeholder="Username" />
          <AuthInput label="Password" value={auth.basic?.password ?? ""} onChange={(v) => set("basic", "password", v)} placeholder="Password" type="password" />
          <p className="text-xs text-slate-600">Sent as Base64-encoded: <code className="text-violet-400">Authorization: Basic &lt;credentials&gt;</code></p>
        </div>
      )}

      {auth.type === "api-key" && (
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <AuthInput label="Key name" value={auth.apiKey?.key ?? ""} onChange={(v) => onChange({ ...auth, apiKey: { key: v, value: auth.apiKey?.value ?? "", in: auth.apiKey?.in ?? "header" } })} placeholder="X-API-Key" />
            <AuthInput label="Value" value={auth.apiKey?.value ?? ""} onChange={(v) => onChange({ ...auth, apiKey: { key: auth.apiKey?.key ?? "", value: v, in: auth.apiKey?.in ?? "header" } })} placeholder="your-api-key" />
          </div>
          <div>
            <label className="text-xs text-slate-500">Send in</label>
            <div className="flex gap-2 mt-1">
              {(["header", "query"] as const).map((loc) => (
                <button key={loc} onClick={() => onChange({ ...auth, apiKey: { key: auth.apiKey?.key ?? "", value: auth.apiKey?.value ?? "", in: loc } })}
                  className={`px-3 py-1 rounded text-xs border transition-colors ${(auth.apiKey?.in ?? "header") === loc ? "bg-violet-600/20 border-violet-500/50 text-violet-400" : "border-[#2a2d3e] text-slate-500 hover:text-slate-300"}`}>
                  {loc}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {auth.type === "oauth2" && (
        <div className="space-y-2">
          <AuthInput label="Token URL" value={auth.oauth2?.tokenUrl ?? ""} onChange={(v) => set("oauth2", "tokenUrl", v)} placeholder="https://auth.example.com/token" mono />
          <div className="grid grid-cols-2 gap-2">
            <AuthInput label="Client ID" value={auth.oauth2?.clientId ?? ""} onChange={(v) => set("oauth2", "clientId", v)} placeholder="client_id" />
            <AuthInput label="Client Secret" value={auth.oauth2?.clientSecret ?? ""} onChange={(v) => set("oauth2", "clientSecret", v)} placeholder="client_secret" type="password" />
          </div>
          <AuthInput label="Scope" value={auth.oauth2?.scope ?? ""} onChange={(v) => set("oauth2", "scope", v)} placeholder="openid profile email" />
        </div>
      )}

      {auth.type === "jwt" && (
        <div className="space-y-2">
          <AuthSelect label="Algorithm" value={auth.jwt?.algorithm ?? "HS256"} options={["HS256", "HS384", "HS512", "RS256"]} onChange={(v) => set("jwt", "algorithm", v)} />
          <AuthInput label="Secret" value={auth.jwt?.secret ?? ""} onChange={(v) => set("jwt", "secret", v)} placeholder="your-secret" mono />
          <div>
            <label className="text-xs text-slate-500">Payload (JSON)</label>
            <textarea
              value={auth.jwt?.payload ?? ""}
              onChange={(e) => set("jwt", "payload", e.target.value)}
              placeholder={'{\n  "sub": "1234567890",\n  "iat": 1516239022\n}'}
              className="w-full bg-[#1a1d27] border border-[#2a2d3e] rounded-lg px-3 py-2 text-sm text-slate-300 outline-none focus:border-violet-500/50 mt-1 font-mono h-24 resize-none"
            />
          </div>
          <AuthInput label="Header prefix" value={auth.jwt?.prefix ?? "Bearer"} onChange={(v) => set("jwt", "prefix", v)} placeholder="Bearer" />
          <p className="text-xs text-slate-600">Sent as: <code className="text-violet-400">Authorization: Bearer &lt;jwt&gt;</code></p>
        </div>
      )}

      {auth.type === "digest" && (
        <div className="space-y-2">
          <AuthInput label="Username" value={auth.digest?.username ?? ""} onChange={(v) => set("digest", "username", v)} placeholder="Username" />
          <AuthInput label="Password" value={auth.digest?.password ?? ""} onChange={(v) => set("digest", "password", v)} placeholder="Password" type="password" />
          <p className="text-xs text-slate-600">Digest auth — the challenge/response is handled automatically by the server.</p>
        </div>
      )}

      {auth.type === "oauth1" && (
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <AuthInput label="Consumer Key" value={auth.oauth1?.consumerKey ?? ""} onChange={(v) => set("oauth1", "consumerKey", v)} placeholder="consumer_key" />
            <AuthInput label="Consumer Secret" value={auth.oauth1?.consumerSecret ?? ""} onChange={(v) => set("oauth1", "consumerSecret", v)} placeholder="consumer_secret" type="password" />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <AuthInput label="Access Token" value={auth.oauth1?.accessToken ?? ""} onChange={(v) => set("oauth1", "accessToken", v)} placeholder="access_token" />
            <AuthInput label="Token Secret" value={auth.oauth1?.tokenSecret ?? ""} onChange={(v) => set("oauth1", "tokenSecret", v)} placeholder="token_secret" type="password" />
          </div>
          <AuthSelect label="Signature Method" value={auth.oauth1?.signatureMethod ?? "HMAC-SHA1"} options={["HMAC-SHA1", "HMAC-SHA256", "RSA-SHA1"]} onChange={(v) => set("oauth1", "signatureMethod", v)} />
        </div>
      )}
    </div>
  );
}

function ScriptsPanel({ pre, post, onChange }: {
  pre: string;
  post: string;
  onChange: (field: "pre" | "post", value: string) => void;
}) {
  const [activeScript, setActiveScript] = useState<"pre" | "post">("pre");

  return (
    <div className="px-4 space-y-3 h-full flex flex-col">
      <div className="flex gap-2">
        {(["pre", "post"] as const).map((s) => (
          <button
            key={s}
            onClick={() => setActiveScript(s)}
            className={`px-3 py-1 rounded text-xs font-medium border transition-colors ${
              activeScript === s
                ? "bg-violet-600/20 border-violet-500/50 text-violet-400"
                : "border-[#2a2d3e] text-slate-500 hover:text-slate-300"
            }`}
          >
            {s === "pre" ? "Pre-request" : "Post-response"}
          </button>
        ))}
      </div>

      <div className="text-xs text-slate-600 space-y-0.5">
        {activeScript === "pre" ? (
          <p>Runs before the request. Access: <code className="text-violet-400">tf.request</code>, <code className="text-violet-400">tf.env.get/set(key)</code></p>
        ) : (
          <p>Runs after the response. Access: <code className="text-violet-400">tf.response</code>, <code className="text-violet-400">tf.env.set(key, val)</code></p>
        )}
      </div>

      <textarea
        value={activeScript === "pre" ? pre : post}
        onChange={(e) => onChange(activeScript, e.target.value)}
        placeholder={activeScript === "pre"
          ? "// Pre-request script\n// tf.env.set('token', 'abc123');\n// tf.request.headers['X-Custom'] = 'value';"
          : "// Post-response script\n// const body = JSON.parse(tf.response.body);\n// tf.env.set('userId', body.id);"}
        className="flex-1 w-full bg-[#1a1d27] border border-[#2a2d3e] rounded-lg p-3 font-mono text-sm text-slate-300 outline-none focus:border-violet-500/50 resize-none min-h-[160px]"
        spellCheck={false}
      />
    </div>
  );
}

const OPERATORS: TraceAssertion["operator"][] = ["==", "!=", "<", ">", "<=", ">=", "contains", "not-contains", "exists", "not-exists"];

const OPERATOR_LABELS: Record<string, string> = {
  "==": "== equals", "!=": "!= not equals",
  "<": "< less than", ">": "> greater than",
  "<=": "<= ≤", ">=": ">= ≥",
  "contains": "contains", "not-contains": "not contains",
  "exists": "exists", "not-exists": "not exists",
};

const TRACE_PROPERTY_GROUPS = [
  { group: "Span", items: ["duration", "status", "span.name", "service.name", "depth"] },
  { group: "HTTP", items: ["http.status_code", "http.method", "http.url", "http.target"] },
  { group: "Database", items: ["db.system", "db.name", "db.statement", "db.rows_returned"] },
  { group: "Cache", items: ["cache.system", "cache.key", "cache.hit"] },
  { group: "Error", items: ["error", "error.message"] },
];

const TRACE_TEMPLATES: { label: string; desc: string; a: Omit<TraceAssertion, "id"> }[] = [
  { label: "All spans fast", desc: "Every span < 500ms", a: { enabled: true, spanFilter: "", property: "duration", operator: "<", expected: "500" } },
  { label: "No errors", desc: "No span has error status", a: { enabled: true, spanFilter: "", property: "status", operator: "!=", expected: "error" } },
  { label: "DB < 100ms", desc: "DB spans under 100ms", a: { enabled: true, spanFilter: "span[db.system]", property: "duration", operator: "<", expected: "100" } },
  { label: "DB span exists", desc: "At least one db span", a: { enabled: true, spanFilter: "db", property: "span.name", operator: "exists", expected: "" } },
];

const RESPONSE_TEMPLATES: { label: string; desc: string; a: Omit<ResponseAssertion, "id"> }[] = [
  { label: "HTTP 200", desc: "Status code is 200", a: { enabled: true, source: "status", property: "", operator: "==", expected: "200" } },
  { label: "Status 2xx", desc: "Status < 300", a: { enabled: true, source: "status", property: "", operator: "<", expected: "300" } },
  { label: "Fast response", desc: "Response time < 1000ms", a: { enabled: true, source: "duration", property: "", operator: "<", expected: "1000" } },
  { label: "JSON body", desc: "Content-Type is JSON", a: { enabled: true, source: "header", property: "content-type", operator: "contains", expected: "application/json" } },
];

// ── Response assertion row ────────────────────────────────────────────────────

function ResponseAssertionRow({ a, result, onUpdate, onRemove }: {
  a: ResponseAssertion;
  result?: ResponseAssertionResult;
  onUpdate: (patch: Partial<ResponseAssertion>) => void;
  onRemove: () => void;
}) {
  const borderColor = !result ? "border-[#2a2d3e]"
    : result.status === "pass" ? "border-emerald-500/40"
    : result.status === "fail" ? "border-red-500/40"
    : "border-[#2a2d3e]";

  const needsProperty = a.source === "header" || a.source === "body";
  const needsExpected = !["exists", "not-exists"].includes(a.operator);

  return (
    <div className={`border rounded-lg overflow-hidden transition-all ${borderColor}`}>
      <div className="bg-[#1a1d27] px-3 py-2.5 space-y-2">
        <div className="flex items-center gap-2">
          <input type="checkbox" checked={a.enabled} onChange={(e) => onUpdate({ enabled: e.target.checked })} className="accent-violet-500 shrink-0" />
          <span className="text-[11px] text-slate-500 shrink-0">Check</span>
          <select
            value={a.source}
            onChange={(e) => onUpdate({ source: e.target.value as ResponseAssertionSource, property: "" })}
            className="bg-[#0f1117] border border-[#2a2d3e] focus:border-violet-500/50 rounded px-2 py-1 text-xs text-violet-400 outline-none font-mono"
          >
            <option value="status">status</option>
            <option value="statusText">statusText</option>
            <option value="duration">duration (ms)</option>
            <option value="size">size (bytes)</option>
            <option value="header">header</option>
            <option value="body">body JSON</option>
          </select>
          {needsProperty && (
            <input
              value={a.property}
              onChange={(e) => onUpdate({ property: e.target.value })}
              placeholder={a.source === "header" ? "content-type" : "user.id"}
              className="w-32 bg-[#0f1117] border border-[#2a2d3e] focus:border-violet-500/50 rounded px-2 py-1 text-xs text-slate-300 outline-none font-mono"
            />
          )}
          <select
            value={a.operator}
            onChange={(e) => onUpdate({ operator: e.target.value as ResponseAssertion["operator"] })}
            className="bg-[#0f1117] border border-[#2a2d3e] focus:border-violet-500/50 rounded px-2 py-1 text-xs text-slate-300 outline-none"
          >
            {OPERATORS.map((op) => <option key={op} value={op}>{OPERATOR_LABELS[op]}</option>)}
          </select>
          {needsExpected && (
            <input
              value={a.expected}
              onChange={(e) => onUpdate({ expected: e.target.value })}
              placeholder="value"
              className="flex-1 bg-[#0f1117] border border-[#2a2d3e] focus:border-violet-500/50 rounded px-2 py-1 text-xs text-amber-400 outline-none font-mono"
            />
          )}
          <button onClick={onRemove} className="ml-1 text-slate-600 hover:text-red-400 text-base leading-none shrink-0">×</button>
        </div>
      </div>
      {result && (
        <div className={`px-3 py-1.5 text-xs flex items-center gap-2 ${
          result.status === "pass" ? "bg-emerald-500/5 text-emerald-400"
          : result.status === "fail" ? "bg-red-500/5 text-red-400"
          : "bg-[#0f1117] text-slate-500"
        }`}>
          <span className="font-bold">{result.status === "pass" ? "✓" : result.status === "fail" ? "✗" : "–"}</span>
          <span>{result.message}</span>
          {result.actual && result.status === "fail" && <span className="ml-auto text-slate-600">got: {result.actual}</span>}
        </div>
      )}
    </div>
  );
}

// ── Trace assertion row ───────────────────────────────────────────────────────

function TraceAssertionRow({ a, result, onUpdate, onRemove }: {
  a: TraceAssertion;
  result?: AssertionResult;
  onUpdate: (patch: Partial<TraceAssertion>) => void;
  onRemove: () => void;
}) {
  const allProps = TRACE_PROPERTY_GROUPS.flatMap((g) => g.items);
  const isCustom = !allProps.includes(a.property);
  const borderColor = !result ? "border-[#2a2d3e]"
    : result.status === "pass" ? "border-emerald-500/40"
    : result.status === "fail" ? "border-red-500/40"
    : "border-[#2a2d3e]";

  return (
    <div className={`border rounded-lg overflow-hidden transition-all ${borderColor}`}>
      <div className="bg-[#1a1d27] px-3 py-2.5 space-y-2">
        {/* Row 1: filter */}
        <div className="flex items-center gap-2">
          <input type="checkbox" checked={a.enabled} onChange={(e) => onUpdate({ enabled: e.target.checked })} className="accent-violet-500 shrink-0" />
          <span className="text-[11px] text-slate-500 shrink-0">On span</span>
          <input
            value={a.spanFilter}
            onChange={(e) => onUpdate({ spanFilter: e.target.value })}
            placeholder='all  (or "db" or span[db.system="postgresql"])'
            title='Leave empty for all spans. Or type "db" to filter by name, or span[attr="value"] for attribute selector.'
            className="flex-1 bg-[#0f1117] border border-[#2a2d3e] focus:border-violet-500/50 rounded px-2 py-1 text-xs text-slate-300 outline-none placeholder-slate-600 font-mono"
          />
          <button onClick={onRemove} className="ml-1 text-slate-600 hover:text-red-400 text-base leading-none shrink-0">×</button>
        </div>
        {/* Row 2: property + operator + expected */}
        <div className="flex items-center gap-2 ml-5">
          <span className="text-[11px] text-slate-500 shrink-0">Check</span>
          <select
            value={isCustom ? "__custom" : a.property}
            onChange={(e) => { if (e.target.value !== "__custom") onUpdate({ property: e.target.value }); }}
            className="bg-[#0f1117] border border-[#2a2d3e] focus:border-violet-500/50 rounded px-2 py-1 text-xs text-violet-400 outline-none font-mono"
          >
            {TRACE_PROPERTY_GROUPS.map((g) => (
              <optgroup key={g.group} label={g.group}>
                {g.items.map((p) => <option key={p} value={p}>{p}</option>)}
              </optgroup>
            ))}
            {isCustom && <option value="__custom">{a.property}</option>}
          </select>
          {isCustom && (
            <input value={a.property} onChange={(e) => onUpdate({ property: e.target.value })}
              className="w-36 bg-[#0f1117] border border-[#2a2d3e] rounded px-2 py-1 text-xs text-violet-400 outline-none font-mono" />
          )}
          <select
            value={a.operator}
            onChange={(e) => onUpdate({ operator: e.target.value as TraceAssertion["operator"] })}
            className="bg-[#0f1117] border border-[#2a2d3e] focus:border-violet-500/50 rounded px-2 py-1 text-xs text-slate-300 outline-none"
          >
            {OPERATORS.map((op) => <option key={op} value={op}>{OPERATOR_LABELS[op]}</option>)}
          </select>
          {!["exists", "not-exists"].includes(a.operator) && (
            <input
              value={a.expected}
              onChange={(e) => onUpdate({ expected: e.target.value })}
              placeholder="value"
              className="flex-1 bg-[#0f1117] border border-[#2a2d3e] focus:border-violet-500/50 rounded px-2 py-1 text-xs text-amber-400 outline-none font-mono"
            />
          )}
        </div>
      </div>
      {result && (
        <div className={`px-3 py-1.5 text-xs flex items-center gap-2 ${
          result.status === "pass" ? "bg-emerald-500/5 text-emerald-400"
          : result.status === "fail" ? "bg-red-500/5 text-red-400"
          : "bg-[#0f1117] text-slate-500"
        }`}>
          <span className="font-bold">{result.status === "pass" ? "✓" : result.status === "fail" ? "✗" : "–"}</span>
          <span>{result.message}</span>
          {result.matchedSpans > 0 && <span className="ml-auto text-slate-600">{result.matchedSpans} span{result.matchedSpans > 1 ? "s" : ""}</span>}
        </div>
      )}
    </div>
  );
}

// ── AssertionsPanel ───────────────────────────────────────────────────────────

function AssertionsPanel({ traceAssertions, onChangeTrace, responseAssertions, onChangeResponse, traces, lastResponse }: {
  traceAssertions: TraceAssertion[];
  onChangeTrace: (a: TraceAssertion[]) => void;
  responseAssertions: ResponseAssertion[];
  onChangeResponse: (a: ResponseAssertion[]) => void;
  traces: ReturnType<typeof useTraceStore.getState>["traces"];
  lastResponse: ReturnType<typeof useRequestStore.getState>["response"];
}) {
  const [subTab, setSubTab] = useState<"response" | "trace">("response");
  const [traceResults, setTraceResults] = useState<AssertionResult[]>([]);
  const [responseResults, setResponseResults] = useState<ResponseAssertionResult[]>([]);
  const [traceRan, setTraceRan] = useState(false);
  const [responseRan, setResponseRan] = useState(false);

  // Auto-run response assertions whenever response changes
  useEffect(() => {
    if (!lastResponse || responseAssertions.filter((a) => a.enabled).length === 0) return;
    setResponseResults(runResponseAssertions(responseAssertions, lastResponse));
    setResponseRan(true);
  }, [lastResponse]);  // eslint-disable-line react-hooks/exhaustive-deps

  const addTrace = () => onChangeTrace([...traceAssertions, { id: crypto.randomUUID(), enabled: true, spanFilter: "", property: "duration", operator: "<", expected: "500" }]);
  const addResponse = () => onChangeResponse([...responseAssertions, { id: crypto.randomUUID(), enabled: true, source: "status", property: "", operator: "==", expected: "200" }]);

  const traceTotal = traceAssertions.filter((a) => a.enabled).length;
  const responseTotal = responseAssertions.filter((a) => a.enabled).length;
  const tracePassed = traceResults.filter((r) => r.status === "pass").length;
  const traceFailed = traceResults.filter((r) => r.status === "fail").length;
  const resPassed = responseResults.filter((r) => r.status === "pass").length;
  const resFailed = responseResults.filter((r) => r.status === "fail").length;

  return (
    <div className="flex flex-col h-full">
      {/* Sub-tabs */}
      <div className="flex items-center gap-1 px-4 pb-2 border-b border-[#1e2130]">
        {(["response", "trace"] as const).map((t) => {
          const count = t === "response" ? responseTotal : traceTotal;
          const failed = t === "response" ? resFailed : traceFailed;
          const passed = t === "response" ? resPassed : tracePassed;
          const ran = t === "response" ? responseRan : traceRan;
          return (
            <button
              key={t}
              onClick={() => setSubTab(t)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium transition-colors ${
                subTab === t ? "bg-[#1e2130] text-slate-200" : "text-slate-500 hover:text-slate-300"
              }`}
            >
              {t === "response" ? "Response" : "Trace spans"}
              {count > 0 && (
                <span className={`px-1.5 py-0.5 rounded-full text-[10px] ${
                  ran && failed > 0 ? "bg-red-500/20 text-red-400"
                  : ran && passed === count ? "bg-emerald-500/20 text-emerald-400"
                  : "bg-[#2a2d3e] text-slate-400"
                }`}>
                  {ran ? `${passed}/${count}` : count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
        {/* ── Response tab ── */}
        {subTab === "response" && (
          <>
            {/* Status banner */}
            {lastResponse ? (
              <div className={`flex items-center gap-2 px-3 py-2 rounded-lg text-xs border ${
                lastResponse.status >= 200 && lastResponse.status < 300 ? "bg-emerald-500/5 border-emerald-500/20" : "bg-red-500/5 border-red-500/20"
              }`}>
                <span className={`font-bold text-sm ${lastResponse.status < 300 ? "text-emerald-400" : "text-red-400"}`}>{lastResponse.status}</span>
                <span className="text-slate-400">{lastResponse.statusText}</span>
                <span className="text-slate-600">· {lastResponse.duration}ms · {(lastResponse.size / 1024).toFixed(1)}KB</span>
                {responseRan && (
                  <span className={`ml-auto font-medium ${resFailed > 0 ? "text-red-400" : "text-emerald-400"}`}>
                    {resFailed > 0 ? `✗ ${resFailed} failed` : `✓ ${resPassed} passed`}
                  </span>
                )}
              </div>
            ) : (
              <div className="flex items-center gap-2 px-3 py-2 bg-[#1a1d27] border border-[#2a2d3e] rounded-lg text-xs text-slate-500">
                <div className="w-2 h-2 rounded-full bg-slate-600 shrink-0" />
                Send a request first — response assertions run automatically.
              </div>
            )}

            {/* Templates when empty */}
            {responseAssertions.length === 0 && (
              <div className="grid grid-cols-2 gap-2">
                {RESPONSE_TEMPLATES.map((tpl) => (
                  <button key={tpl.label} onClick={() => onChangeResponse([...responseAssertions, { id: crypto.randomUUID(), ...tpl.a }])}
                    className="text-left px-3 py-2.5 border border-[#2a2d3e] hover:border-violet-500/40 hover:bg-violet-500/5 rounded-lg transition-colors group">
                    <p className="text-xs font-medium text-slate-300 group-hover:text-violet-400">{tpl.label}</p>
                    <p className="text-[11px] text-slate-600 mt-0.5">{tpl.desc}</p>
                  </button>
                ))}
              </div>
            )}

            {/* Assertion rows */}
            <div className="space-y-2">
              {responseAssertions.map((a) => (
                <ResponseAssertionRow
                  key={a.id}
                  a={a}
                  result={responseRan ? responseResults.find((r) => r.assertionId === a.id) : undefined}
                  onUpdate={(patch) => { onChangeResponse(responseAssertions.map((x) => x.id === a.id ? { ...x, ...patch } : x)); setResponseRan(false); }}
                  onRemove={() => onChangeResponse(responseAssertions.filter((x) => x.id !== a.id))}
                />
              ))}
            </div>

            <button onClick={addResponse}
              className="flex items-center gap-1.5 px-3 py-1.5 border border-[#2a2d3e] hover:border-violet-500/50 hover:text-violet-400 rounded text-xs text-slate-400 transition-colors">
              + Add assertion
            </button>
          </>
        )}

        {/* ── Trace tab ── */}
        {subTab === "trace" && (
          <>
            {/* Status banner */}
            {traces[0] ? (
              <div className="flex items-center gap-3 px-3 py-2 bg-violet-500/5 border border-violet-500/20 rounded-lg text-xs">
                <div className="w-2 h-2 rounded-full bg-violet-400 shrink-0" />
                <div className="flex-1 min-w-0">
                  <span className="text-slate-400">Last trace: </span>
                  <span className="text-violet-400 font-medium">{traces[0].rootName}</span>
                  <span className="text-slate-500"> · {traces[0].spanCount} spans · {traces[0].durationMs}ms</span>
                  {traces[0].hasError && <span className="ml-2 text-red-400">· errors</span>}
                </div>
                <button
                  onClick={() => { setTraceResults(runAssertions(traceAssertions, traces)); setTraceRan(true); }}
                  disabled={traceTotal === 0}
                  className="flex items-center gap-1.5 px-3 py-1 bg-violet-600 hover:bg-violet-500 disabled:opacity-40 disabled:cursor-not-allowed rounded text-white text-xs font-medium transition-colors shrink-0"
                >
                  ▶ Run
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2 px-3 py-2 bg-[#1a1d27] border border-[#2a2d3e] rounded-lg text-xs text-slate-500">
                <div className="w-2 h-2 rounded-full bg-slate-600 shrink-0" />
                No trace received yet. Send a request or run your service on port 4319.
              </div>
            )}

            {/* Templates when empty */}
            {traceAssertions.length === 0 && (
              <div className="grid grid-cols-2 gap-2">
                {TRACE_TEMPLATES.map((tpl) => (
                  <button key={tpl.label} onClick={() => onChangeTrace([...traceAssertions, { id: crypto.randomUUID(), ...tpl.a }])}
                    className="text-left px-3 py-2.5 border border-[#2a2d3e] hover:border-violet-500/40 hover:bg-violet-500/5 rounded-lg transition-colors group">
                    <p className="text-xs font-medium text-slate-300 group-hover:text-violet-400">{tpl.label}</p>
                    <p className="text-[11px] text-slate-600 mt-0.5">{tpl.desc}</p>
                  </button>
                ))}
              </div>
            )}

            <div className="space-y-2">
              {traceAssertions.map((a) => (
                <TraceAssertionRow
                  key={a.id}
                  a={a}
                  result={traceRan ? traceResults.find((r) => r.assertionId === a.id) : undefined}
                  onUpdate={(patch) => { onChangeTrace(traceAssertions.map((x) => x.id === a.id ? { ...x, ...patch } : x)); setTraceRan(false); }}
                  onRemove={() => onChangeTrace(traceAssertions.filter((x) => x.id !== a.id))}
                />
              ))}
            </div>

            <button onClick={addTrace}
              className="flex items-center gap-1.5 px-3 py-1.5 border border-[#2a2d3e] hover:border-violet-500/50 hover:text-violet-400 rounded text-xs text-slate-400 transition-colors">
              + Add assertion
            </button>

            {traceRan && traceResults.length > 0 && (
              <div className="flex items-center gap-4 px-3 py-2 rounded-lg bg-[#1a1d27] border border-[#2a2d3e] text-xs">
                <span className="text-emerald-400 font-medium">✓ {tracePassed} passed</span>
                <span className="text-red-400 font-medium">✗ {traceFailed} failed</span>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function Toggle({ label, description, checked, onChange }: {
  label: string; description?: string; checked: boolean; onChange: (v: boolean) => void;
}) {
  return (
    <div className="flex items-start justify-between gap-6 py-2.5 border-b border-[#1a1d27] last:border-0">
      <div className="min-w-0 flex-1">
        <p className="text-xs text-slate-300 font-medium">{label}</p>
        {description && <p className="text-xs text-slate-600 mt-0.5">{description}</p>}
      </div>
      <button
        onClick={() => onChange(!checked)}
        className={`shrink-0 flex items-center w-10 h-5 rounded-full px-0.5 transition-colors mt-0.5 ${checked ? "bg-violet-600 justify-end" : "bg-[#2a2d3e] justify-start"}`}
      >
        <span className="w-4 h-4 rounded-full bg-white shadow-sm" />
      </button>
    </div>
  );
}

function SettingsPanel({ settings, onChange }: {
  settings: RequestSettings;
  onChange: (s: RequestSettings) => void;
}) {
  const s = { ...DEFAULT_SETTINGS, ...settings };
  const upd = (patch: Partial<RequestSettings>) => onChange({ ...s, ...patch });
  const TLS_VERSIONS = ["TLSv1", "TLSv1.1", "TLSv1.2", "TLSv1.3"];

  return (
    <div className="px-4 space-y-4 text-xs">
      {/* HTTP Version */}
      <div>
        <label className="text-slate-500 uppercase tracking-wide text-[10px] font-semibold">HTTP Version</label>
        <div className="flex gap-2 mt-2">
          {(["HTTP/1.x", "HTTP/2"] as const).map((v) => (
            <button key={v} onClick={() => upd({ httpVersion: v })}
              className={`px-3 py-1.5 rounded border text-xs font-medium transition-colors ${s.httpVersion === v ? "bg-violet-600/20 border-violet-500/50 text-violet-400" : "border-[#2a2d3e] text-slate-500 hover:text-slate-300"}`}>
              {v}
            </button>
          ))}
        </div>
      </div>

      {/* Toggles */}
      <div>
        <label className="text-slate-500 uppercase tracking-wide text-[10px] font-semibold">Request Behavior</label>
        <div className="mt-2">
          <Toggle label="Enable SSL certificate verification" description="Verification failures will abort the request." checked={s.sslVerification} onChange={(v) => upd({ sslVerification: v })} />
          <Toggle label="Automatically follow redirects" description="Follow HTTP 3xx responses as redirects." checked={s.followRedirects} onChange={(v) => upd({ followRedirects: v })} />
          <Toggle label="Follow original HTTP method" description="Redirect with the original method instead of GET." checked={s.followOriginalMethod} onChange={(v) => upd({ followOriginalMethod: v })} />
          <Toggle label="Follow Authorization header" description="Retain authorization header when redirecting to a different hostname." checked={s.followAuthHeader} onChange={(v) => upd({ followAuthHeader: v })} />
          <Toggle label="Remove Referer header on redirect" description="Remove the Referer header when a redirect happens." checked={s.removeRefererOnRedirect} onChange={(v) => upd({ removeRefererOnRedirect: v })} />
          <Toggle label="Enable strict HTTP parser" description="Restrict responses with invalid HTTP headers." checked={s.strictHttpParser} onChange={(v) => upd({ strictHttpParser: v })} />
          <Toggle label="Encode URL automatically" description="Encode the URL's path, query parameters, and authentication fields." checked={s.encodeUrl} onChange={(v) => upd({ encodeUrl: v })} />
          <Toggle label="Disable cookie jar" description="Prevent cookies from being stored or sent for this request." checked={s.disableCookieJar} onChange={(v) => upd({ disableCookieJar: v })} />
          <Toggle label="Use server cipher suite during handshake" description="Use the server's cipher suite order instead of the client's." checked={s.useServerCipherSuite} onChange={(v) => upd({ useServerCipherSuite: v })} />
        </div>
      </div>

      {/* Max redirects */}
      <div>
        <label className="text-slate-500 uppercase tracking-wide text-[10px] font-semibold">Maximum number of redirects</label>
        <input
          type="number"
          min={0}
          max={100}
          value={s.maxRedirects}
          onChange={(e) => upd({ maxRedirects: Number(e.target.value) })}
          className="mt-2 w-24 bg-[#1a1d27] border border-[#2a2d3e] rounded px-3 py-1.5 text-slate-300 outline-none focus:border-violet-500/50"
        />
      </div>

      {/* TLS protocols */}
      <div>
        <label className="text-slate-500 uppercase tracking-wide text-[10px] font-semibold">TLS/SSL protocols disabled during handshake</label>
        <div className="flex gap-2 mt-2 flex-wrap">
          {TLS_VERSIONS.map((v) => {
            const active = s.disabledTlsProtocols.includes(v);
            return (
              <button key={v} onClick={() => upd({ disabledTlsProtocols: active ? s.disabledTlsProtocols.filter((p) => p !== v) : [...s.disabledTlsProtocols, v] })}
                className={`px-2.5 py-1 rounded border text-xs transition-colors ${active ? "bg-red-500/20 border-red-500/50 text-red-400" : "border-[#2a2d3e] text-slate-500 hover:text-slate-300"}`}>
                {v}
              </button>
            );
          })}
        </div>
      </div>

      {/* Cipher suites */}
      <div>
        <label className="text-slate-500 uppercase tracking-wide text-[10px] font-semibold">Cipher suite selection</label>
        <input
          value={s.cipherSuites}
          onChange={(e) => upd({ cipherSuites: e.target.value })}
          placeholder="Enter cipher suites..."
          className="mt-2 w-full bg-[#1a1d27] border border-[#2a2d3e] rounded px-3 py-1.5 text-slate-300 outline-none focus:border-violet-500/50 font-mono"
        />
      </div>
    </div>
  );
}

export default function RequestPanel() {
  const { activeRequest, updateActiveRequest, markSaved, setResponse, setLoading, loading, isDirty, collections, updateRequestInCollection, response } = useRequestStore();
  const { log } = useConsoleStore();
  const { resolve } = useEnvStore();
  const { traces } = useTraceStore();
  const [tab, setTab] = useState<Tab>("Params");


  const applyAuth = (headers: Record<string, string>, auth: Auth) => {
    if (auth.type === "bearer" && auth.bearer?.token) {
      headers["Authorization"] = `Bearer ${resolve(auth.bearer.token)}`;
    } else if (auth.type === "basic" && auth.basic?.username) {
      const encoded = btoa(`${resolve(auth.basic.username)}:${resolve(auth.basic.password ?? "")}`);
      headers["Authorization"] = `Basic ${encoded}`;
    } else if (auth.type === "api-key" && auth.apiKey?.key && auth.apiKey.in === "header") {
      headers[resolve(auth.apiKey.key)] = resolve(auth.apiKey.value);
    }
  };

  const runScript = (script: string, context: Record<string, unknown>) => {
    if (!script.trim()) return;
    try {
      const fn = new Function("tf", script);
      fn(context);
    } catch (err) {
      log("warn", "Script error", String(err));
    }
  };

  const sendRequest = async () => {
    const { method, url, headers, params, body, auth, scripts } = activeRequest;
    if (!url) return;

    setLoading(true);
    setResponse(null);
    const start = Date.now();

    const resolvedUrl = resolve(url);
    log("info", `→ ${method} ${resolvedUrl}`);

    try {
      const enabledHeaders: Record<string, string> = Object.fromEntries(
        headers.filter((h) => h.enabled && h.key).map((h) => [resolve(h.key), resolve(h.value)])
      );
      const enabledParams: Record<string, string> = Object.fromEntries(
        params.filter((p) => p.enabled && p.key).map((p) => [resolve(p.key), resolve(p.value)])
      );

      // Apply auth
      applyAuth(enabledHeaders, auth ?? { type: "none" });

      // Apply api-key in query
      if ((auth?.type === "api-key") && auth.apiKey?.in === "query" && auth.apiKey.key) {
        enabledParams[resolve(auth.apiKey.key)] = resolve(auth.apiKey.value);
      }

      let data: unknown = undefined;
      if (body.type === "json" && body.content) {
        try { data = JSON.parse(resolve(body.content)); } catch { data = resolve(body.content); }
        enabledHeaders["Content-Type"] = "application/json";
      } else if (body.type === "text" && body.content) {
        data = resolve(body.content);
      }

      // Pre-request script
      const preCtx = {
        request: { headers: enabledHeaders, params: enabledParams, body: data },
        env: {
          get: (k: string) => useEnvStore.getState().resolve(`{{${k}}}`),
          set: (k: string, v: string) => {
            const { environments, activeEnvId } = useEnvStore.getState();
            const env = environments.find((e) => e.id === activeEnvId);
            if (!env) return;
            const vars = env.variables.filter((v2) => v2.key !== k);
            vars.push({ key: k, value: v, enabled: true, secret: false });
            useEnvStore.getState().updateVariable(env.id, vars);
          },
        },
      };
      runScript(scripts?.pre ?? "", preCtx);

      const res = await axios.request({
        method,
        url: resolvedUrl,
        headers: enabledHeaders,
        params: enabledParams,
        data,
        validateStatus: () => true,
        transformResponse: [(d) => d],
      });

      const duration = Date.now() - start;
      const bodyText = typeof res.data === "string" ? res.data : JSON.stringify(res.data);

      const responseData = {
        status: res.status,
        statusText: res.statusText,
        headers: res.headers as Record<string, string>,
        body: bodyText,
        duration,
        size: new Blob([bodyText]).size,
      };
      setResponse(responseData);

      // Post-response script
      const postCtx = {
        response: { status: res.status, body: bodyText, headers: res.headers },
        env: preCtx.env,
      };
      runScript(scripts?.post ?? "", postCtx);

      const isOk = res.status >= 200 && res.status < 300;
      log(
        isOk ? "success" : "error",
        `← ${res.status} ${res.statusText} · ${duration}ms · ${(responseData.size / 1024).toFixed(1)}KB`,
        isOk ? undefined : bodyText.slice(0, 300),
      );
    } catch (err: unknown) {
      const duration = Date.now() - start;
      const message = err instanceof Error ? err.message : "Request failed";
      setResponse({ status: 0, statusText: "Network Error", headers: {}, body: message, duration, size: 0 });
      log("error", `✕ Network Error · ${duration}ms`, message);
    } finally {
      setLoading(false);
    }
  };

  const saveRequest = useCallback(() => {
    for (const col of collections) {
      if (col.requests.find((r) => r.id === activeRequest.id)) {
        updateRequestInCollection(col.id, activeRequest);
        markSaved();
        return;
      }
    }
  }, [collections, activeRequest, updateRequestInCollection, markSaved]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "s") {
        e.preventDefault();
        saveRequest();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [saveRequest]);

  return (
    <div className="flex flex-col h-full bg-[#0f1117]">
      {/* Request name */}
      <div className="px-4 pt-4 pb-2">
        <input
          value={activeRequest.name}
          onChange={(e) => updateActiveRequest({ name: e.target.value })}
          className="bg-transparent text-lg font-semibold text-slate-200 outline-none border-b border-transparent focus:border-[#3a3d4e] w-full pb-0.5"
        />
      </div>

      {/* URL bar */}
      <div className="px-4 py-2">
        <div className="flex items-center gap-2 bg-[#1a1d27] border border-[#2a2d3e] rounded-lg overflow-hidden focus-within:border-violet-500/50 transition-colors">
          <select
            value={activeRequest.method}
            onChange={(e) => updateActiveRequest({ method: e.target.value as HttpMethod })}
            className={`px-3 py-2.5 font-mono font-bold text-sm bg-transparent border-r border-[#2a2d3e] outline-none cursor-pointer ${METHOD_BG[activeRequest.method]}`}
          >
            {METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
          </select>

          <input
            value={activeRequest.url}
            onChange={(e) => updateActiveRequest({ url: e.target.value })}
            onKeyDown={(e) => e.key === "Enter" && sendRequest()}
            placeholder="https://api.example.com/endpoint  (use {{var}} for variables)"
            className="flex-1 bg-transparent py-2.5 px-2 text-slate-200 outline-none placeholder-slate-600 font-mono text-sm"
          />

          <button
            onClick={sendRequest}
            disabled={loading || !activeRequest.url}
            className="px-4 py-2.5 bg-violet-600 hover:bg-violet-500 disabled:opacity-40 disabled:cursor-not-allowed text-white text-sm font-medium flex items-center gap-2 transition-colors"
          >
            <Send size={14} />
            {loading ? "Sending..." : "Send"}
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center border-b border-[#1e2130] px-4 gap-1">
        {TABS.map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`px-3 py-2 text-sm border-b-2 transition-colors ${
              tab === t
                ? "border-violet-500 text-violet-400"
                : "border-transparent text-slate-500 hover:text-slate-300"
            }`}
          >
            {t}
            {t === "Params" && (() => {
              const count = activeRequest.params.filter((p) => p.enabled && p.key).length;
              return count > 0 ? <span className="ml-1.5 text-[10px] bg-[#2a2d3e] text-slate-400 px-1.5 py-0.5 rounded-full">{count}</span> : null;
            })()}
            {t === "Headers" && (() => {
              const count = activeRequest.headers.filter((h) => h.enabled && h.key).length;
              return count > 0 ? <span className="ml-1.5 text-[10px] bg-[#2a2d3e] text-slate-400 px-1.5 py-0.5 rounded-full">{count}</span> : null;
            })()}
            {t === "Body" && activeRequest.body.type !== "none" && (
              <span className="ml-1.5 w-1.5 h-1.5 bg-violet-500 rounded-full inline-block" />
            )}
            {t === "Auth" && activeRequest.auth?.type !== "none" && (
              <span className="ml-1.5 w-1.5 h-1.5 bg-violet-500 rounded-full inline-block" />
            )}
            {t === "Scripts" && isDirty && (activeRequest.scripts?.pre || activeRequest.scripts?.post) && (
              <span className="ml-1.5 w-1.5 h-1.5 bg-amber-500 rounded-full inline-block" />
            )}
          </button>
        ))}
        <div className="ml-auto">
          {isDirty && (
            <button
              onClick={saveRequest}
              className="flex items-center gap-1.5 text-xs text-amber-400 hover:text-amber-300 py-2 px-2 transition-colors"
              title="Unsaved changes (Ctrl+S)"
            >
              <span className="w-1.5 h-1.5 bg-amber-400 rounded-full" />
              <Save size={13} />
              Save
            </button>
          )}
        </div>
      </div>

      {/* Tab content */}
      <div className="flex-1 overflow-y-auto overflow-x-hidden py-2">
        {tab === "Params" && (
          <KVTable
            rows={activeRequest.params}
            onChange={(params) => updateActiveRequest({ params })}
          />
        )}
        {tab === "Headers" && (
          <KVTable
            rows={activeRequest.headers}
            onChange={(headers) => updateActiveRequest({ headers })}
          />
        )}
        {tab === "Body" && (
          <div className="px-4 space-y-3">
            <div className="flex items-center gap-2">
              <div className="flex gap-2">
                {(["none", "json", "text", "form"] as const).map((t) => (
                  <button
                    key={t}
                    onClick={() => updateActiveRequest({ body: { ...activeRequest.body, type: t } })}
                    className={`px-3 py-1 rounded text-xs font-medium border transition-colors ${
                      activeRequest.body.type === t
                        ? "bg-violet-600/20 border-violet-500/50 text-violet-400"
                        : "border-[#2a2d3e] text-slate-500 hover:text-slate-300"
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
              {activeRequest.body.type === "json" && activeRequest.body.content && (() => {
                let isValid = true;
                try { JSON.parse(activeRequest.body.content); } catch { isValid = false; }
                return (
                  <div className="flex items-center gap-2 ml-auto">
                    <span className={`text-xs font-medium ${isValid ? "text-emerald-400" : "text-red-400"}`}>
                      {isValid ? "✓ Valid JSON" : "✕ Invalid JSON"}
                    </span>
                    {isValid && (
                      <button
                        onClick={() => {
                          try {
                            const pretty = JSON.stringify(JSON.parse(activeRequest.body.content), null, 2);
                            updateActiveRequest({ body: { ...activeRequest.body, content: pretty } });
                          } catch {}
                        }}
                        className="text-xs text-slate-500 hover:text-violet-400 border border-[#2a2d3e] hover:border-violet-500/50 px-2 py-0.5 rounded transition-colors"
                      >
                        Beautify
                      </button>
                    )}
                  </div>
                );
              })()}
            </div>
            {activeRequest.body.type !== "none" && (
              <textarea
                value={activeRequest.body.content}
                onChange={(e) => updateActiveRequest({ body: { ...activeRequest.body, content: e.target.value } })}
                placeholder={activeRequest.body.type === "json" ? '{\n  "key": "value"\n}' : "Body content..."}
                className={`w-full h-48 bg-[#1a1d27] border rounded-lg p-3 font-mono text-sm text-slate-300 outline-none resize-none transition-colors ${
                  activeRequest.body.type === "json" && activeRequest.body.content
                    ? (() => { try { JSON.parse(activeRequest.body.content); return "border-emerald-500/30 focus:border-emerald-500/50"; } catch { return "border-red-500/30 focus:border-red-500/50"; } })()
                    : "border-[#2a2d3e] focus:border-violet-500/50"
                }`}
              />
            )}
          </div>
        )}
        {tab === "Auth" && (
          <AuthPanel
            auth={activeRequest.auth ?? { type: "none" }}
            onChange={(auth) => updateActiveRequest({ auth })}
          />
        )}
        {tab === "Scripts" && (
          <ScriptsPanel
            pre={activeRequest.scripts?.pre ?? ""}
            post={activeRequest.scripts?.post ?? ""}
            onChange={(field, value) =>
              updateActiveRequest({ scripts: { ...activeRequest.scripts, pre: activeRequest.scripts?.pre ?? "", post: activeRequest.scripts?.post ?? "", [field]: value } })
            }
          />
        )}
        {tab === "Assertions" && (
          <AssertionsPanel
            traceAssertions={activeRequest.assertions ?? []}
            onChangeTrace={(assertions) => updateActiveRequest({ assertions })}
            responseAssertions={activeRequest.responseAssertions ?? []}
            onChangeResponse={(responseAssertions) => updateActiveRequest({ responseAssertions })}
            traces={traces}
            lastResponse={response}
          />
        )}
        {tab === "Settings" && (
          <SettingsPanel
            settings={{ ...DEFAULT_SETTINGS, ...activeRequest.settings }}
            onChange={(settings) => updateActiveRequest({ settings })}
          />
        )}
      </div>
    </div>
  );
}
