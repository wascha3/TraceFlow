import { useState } from "react";
import { useTraceStore } from "../../store/traceStore";
import { Trace, TraceSpan, TraceSourceType } from "../../types";
import { Activity, ChevronRight, Trash2, AlertCircle, CheckCircle, GitBranch, AlignLeft, Settings, RefreshCw, Plus, X, Loader } from "lucide-react";
import TraceFlowView from "./TraceFlowView";

const SPAN_COLORS = [
  "bg-violet-500", "bg-blue-500", "bg-emerald-500", "bg-amber-500",
  "bg-pink-500", "bg-cyan-500", "bg-orange-500", "bg-teal-500",
];

const KIND_LABELS: Record<number, string> = {
  0: "UNSPECIFIED", 1: "INTERNAL", 2: "SERVER", 3: "CLIENT", 4: "PRODUCER", 5: "CONSUMER",
};

function SpanBar({ span, totalMs, colorIdx }: { span: TraceSpan; totalMs: number; colorIdx: number }) {
  const { setSelectedSpan, selectedSpan } = useTraceStore();
  const isSelected = selectedSpan?.spanId === span.spanId;
  const leftPct = totalMs > 0 ? (span.startOffsetMs / totalMs) * 100 : 0;
  const widthPct = totalMs > 0 ? Math.max((span.durationMs / totalMs) * 100, 0.5) : 0.5;
  const color = SPAN_COLORS[colorIdx % SPAN_COLORS.length];

  return (
    <div
      className={`flex items-center gap-2 px-3 py-1 cursor-pointer rounded transition-colors ${
        isSelected ? "bg-[#2a2d3e]" : "hover:bg-[#1a1d27]"
      }`}
      onClick={() => setSelectedSpan(isSelected ? null : span)}
    >
      {/* Name column */}
      <div className="w-48 shrink-0 flex items-center gap-1 min-w-0" style={{ paddingLeft: `${span.depth * 16}px` }}>
        <ChevronRight size={12} className="text-slate-600 shrink-0" />
        <span className={`text-xs truncate ${span.hasError ? "text-red-400" : "text-slate-300"}`}>
          {span.name}
        </span>
      </div>

      {/* Service */}
      <div className="w-24 shrink-0">
        <span className="text-xs text-slate-500 truncate">{span.serviceName}</span>
      </div>

      {/* Waterfall bar */}
      <div className="flex-1 relative h-5 bg-[#1a1d27] rounded overflow-hidden">
        <div
          className={`absolute top-1 bottom-1 rounded ${color} ${span.hasError ? "opacity-70" : "opacity-80"}`}
          style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
        />
      </div>

      {/* Duration */}
      <div className="w-16 text-right shrink-0">
        <span className={`text-xs font-mono ${span.hasError ? "text-red-400" : "text-slate-400"}`}>
          {span.durationMs}ms
        </span>
      </div>
    </div>
  );
}

function SpanDetail({ span }: { span: TraceSpan }) {
  return (
    <div className="border-t border-[#1e2130] p-4 space-y-3 text-xs bg-[#0c0e16]">
      <div className="flex items-center justify-between">
        <span className="font-semibold text-slate-200">{span.name}</span>
        {span.hasError
          ? <span className="flex items-center gap-1 text-red-400"><AlertCircle size={12} /> ERROR</span>
          : <span className="flex items-center gap-1 text-emerald-400"><CheckCircle size={12} /> OK</span>
        }
      </div>

      <div className="grid grid-cols-2 gap-2">
        {[
          ["Trace ID", span.traceId],
          ["Span ID", span.spanId],
          ["Parent ID", span.parentSpanId ?? "—"],
          ["Kind", KIND_LABELS[span.kind] ?? span.kind],
          ["Service", span.serviceName],
          ["Duration", `${span.durationMs}ms`],
        ].map(([k, v]) => (
          <div key={k}>
            <p className="text-slate-500">{k}</p>
            <p className="text-slate-300 font-mono truncate">{v}</p>
          </div>
        ))}
      </div>

      {span.attributes && span.attributes.length > 0 && (
        <div>
          <p className="text-slate-500 mb-1">Attributes</p>
          <div className="space-y-0.5 max-h-32 overflow-y-auto">
            {span.attributes.map((a) => (
              <div key={a.key} className="grid grid-cols-2 gap-2 py-0.5 border-b border-[#1e2130]">
                <span className="text-violet-400 font-mono truncate">{a.key}</span>
                <span className="text-slate-300 font-mono truncate">
                  {String(a.value?.stringValue ?? a.value?.intValue ?? a.value?.boolValue ?? a.value?.doubleValue ?? "")}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {span.events && span.events.length > 0 && (
        <div>
          <p className="text-slate-500 mb-1">Events</p>
          <div className="space-y-1">
            {span.events.map((e, i) => (
              <div key={i} className="text-slate-400">
                <span className="text-amber-400">{e.name}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function TraceRow({ trace }: { trace: Trace }) {
  const { selectedTrace, setSelectedTrace } = useTraceStore();
  const isSelected = selectedTrace?.id === trace.id;

  return (
    <div
      className={`px-3 py-2 cursor-pointer border-b border-[#1e2130] transition-colors ${
        isSelected ? "bg-[#2a2d3e]" : "hover:bg-[#1a1d27]"
      }`}
      onClick={() => setSelectedTrace(isSelected ? null : trace)}
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 min-w-0">
          {trace.hasError
            ? <AlertCircle size={12} className="text-red-400 shrink-0" />
            : <CheckCircle size={12} className="text-emerald-400 shrink-0" />
          }
          <span className="text-sm text-slate-200 truncate font-medium">{trace.rootName}</span>
        </div>
        <span className="text-xs text-slate-500 font-mono shrink-0 ml-2">{trace.durationMs}ms</span>
      </div>
      <div className="flex items-center gap-3 mt-0.5">
        <span className="text-xs text-violet-400">{trace.serviceName}</span>
        <span className="text-xs text-slate-600">{trace.spanCount} spans</span>
        <span className="text-xs text-slate-600 font-mono truncate">{trace.traceId.slice(0, 16)}…</span>
      </div>
    </div>
  );
}

// ── Sources Panel ─────────────────────────────────────────────────────────────

const SOURCE_ICONS: Record<TraceSourceType, string> = {
  jaeger: "🟠",
  tempo:  "🟣",
};

const DEFAULT_URLS: Record<TraceSourceType, string> = {
  jaeger: "http://localhost:16686",
  tempo:  "http://localhost:3100",
};

function SourcesPanel({ onClose }: { onClose: () => void }) {
  const { sources, addSource, updateSource, removeSource, syncSource, syncingSourceId } = useTraceStore();
  const [adding, setAdding] = useState<TraceSourceType | null>(null);
  const [form, setForm] = useState({ name: "", url: "", service: "", limit: "20" });

  const submitAdd = () => {
    if (!form.url) return;
    addSource({
      type: adding!,
      name: form.name || `${adding} @ ${form.url}`,
      url: form.url,
      enabled: true,
      service: form.service || undefined,
      limit: parseInt(form.limit) || 20,
    });
    setAdding(null);
    setForm({ name: "", url: "", service: "", limit: "20" });
  };

  return (
    <div className="w-80 border-r border-[#1e2130] flex flex-col bg-[#0f1117]">
      {/* Header */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-[#1e2130]">
        <div className="flex items-center gap-2">
          <Settings size={13} className="text-slate-500" />
          <span className="text-sm font-semibold text-slate-200">Trace Sources</span>
        </div>
        <button onClick={onClose} className="text-slate-600 hover:text-slate-400">
          <X size={14} />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-3">
        {/* Built-in OTLP */}
        <div className="px-3 py-2 bg-violet-500/5 border border-violet-500/20 rounded-lg">
          <div className="flex items-center gap-2">
            <div className="w-2 h-2 rounded-full bg-emerald-400 shrink-0 animate-pulse" />
            <span className="text-xs font-medium text-slate-300">OTLP Receiver</span>
            <span className="ml-auto text-[10px] text-emerald-400 font-medium">ACTIVE</span>
          </div>
          <p className="text-[11px] text-slate-600 mt-1">
            Send traces from any OpenTelemetry SDK to
          </p>
          <code className="text-[11px] text-violet-400">http://localhost:4319/v1/traces</code>
          <p className="text-[11px] text-slate-600 mt-1">Compatible with: otel-sdk, otel-collector, all OTLP exporters</p>
        </div>

        {/* External sources */}
        {sources.map((src) => (
          <div key={src.id} className="border border-[#2a2d3e] rounded-lg overflow-hidden">
            <div className="flex items-center gap-2 px-3 py-2 bg-[#1a1d27]">
              <span className="text-sm">{SOURCE_ICONS[src.type]}</span>
              <div className="flex-1 min-w-0">
                <p className="text-xs font-medium text-slate-300 truncate">{src.name}</p>
                <p className="text-[11px] text-slate-600 truncate">{src.url}</p>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <input
                  type="checkbox"
                  checked={src.enabled}
                  onChange={(e) => updateSource(src.id, { enabled: e.target.checked })}
                  className="accent-violet-500"
                  title="Enable/disable"
                />
                <button
                  onClick={() => syncSource(src.id)}
                  disabled={!src.enabled || syncingSourceId === src.id}
                  className="p-1 text-slate-500 hover:text-violet-400 disabled:opacity-40 transition-colors"
                  title="Sync now"
                >
                  {syncingSourceId === src.id
                    ? <Loader size={12} className="animate-spin" />
                    : <RefreshCw size={12} />
                  }
                </button>
                <button onClick={() => removeSource(src.id)} className="p-1 text-slate-600 hover:text-red-400 transition-colors">
                  <X size={12} />
                </button>
              </div>
            </div>
            {src.service && <p className="px-3 py-1 text-[11px] text-slate-600 border-t border-[#1e2130]">Service: {src.service} · Limit: {src.limit}</p>}
          </div>
        ))}

        {/* Add source form */}
        {adding ? (
          <div className="border border-[#2a2d3e] rounded-lg p-3 space-y-2">
            <p className="text-xs font-medium text-slate-300">
              {SOURCE_ICONS[adding]} Add {adding === "jaeger" ? "Jaeger" : "Grafana Tempo"} source
            </p>
            <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder={`e.g. My ${adding} Instance`}
              className="w-full bg-[#0f1117] border border-[#2a2d3e] focus:border-violet-500/50 rounded px-2 py-1.5 text-xs text-slate-300 outline-none" />
            <input value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })}
              placeholder={DEFAULT_URLS[adding]}
              className="w-full bg-[#0f1117] border border-[#2a2d3e] focus:border-violet-500/50 rounded px-2 py-1.5 text-xs text-slate-300 outline-none font-mono" />
            <div className="flex gap-2">
              <input value={form.service} onChange={(e) => setForm({ ...form, service: e.target.value })}
                placeholder="Service filter (optional)"
                className="flex-1 bg-[#0f1117] border border-[#2a2d3e] focus:border-violet-500/50 rounded px-2 py-1.5 text-xs text-slate-300 outline-none" />
              <input value={form.limit} onChange={(e) => setForm({ ...form, limit: e.target.value })}
                placeholder="20" type="number" min="1" max="100"
                className="w-16 bg-[#0f1117] border border-[#2a2d3e] focus:border-violet-500/50 rounded px-2 py-1.5 text-xs text-slate-300 outline-none text-center" />
            </div>
            <div className="flex gap-2 pt-1">
              <button onClick={submitAdd}
                className="flex-1 px-3 py-1.5 bg-violet-600 hover:bg-violet-500 rounded text-xs text-white font-medium transition-colors">
                Add & Sync
              </button>
              <button onClick={() => setAdding(null)}
                className="px-3 py-1.5 border border-[#2a2d3e] hover:border-[#3a3d4e] rounded text-xs text-slate-400 transition-colors">
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-1.5">
            <p className="text-[11px] text-slate-600 px-1">Connect to external trace backends:</p>
            {(["jaeger", "tempo"] as TraceSourceType[]).map((type) => (
              <button key={type} onClick={() => { setAdding(type); setForm({ name: "", url: DEFAULT_URLS[type], service: "", limit: "20" }); }}
                className="w-full flex items-center gap-3 px-3 py-2 border border-[#2a2d3e] hover:border-violet-500/40 hover:bg-violet-500/5 rounded-lg text-left transition-colors group">
                <span className="text-base">{SOURCE_ICONS[type]}</span>
                <div>
                  <p className="text-xs font-medium text-slate-300 group-hover:text-violet-400 transition-colors">
                    {type === "jaeger" ? "Jaeger" : "Grafana Tempo"}
                  </p>
                  <p className="text-[11px] text-slate-600">{DEFAULT_URLS[type]}</p>
                </div>
                <Plus size={12} className="ml-auto text-slate-600 group-hover:text-violet-400 transition-colors" />
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export default function TracePanel() {
  const { traces, selectedTrace, selectedSpan, clearTraces } = useTraceStore();
  const [view, setView] = useState<"waterfall" | "flow">("waterfall");
  const [showSources, setShowSources] = useState(false);

  return (
    <div className="flex h-full bg-[#0f1117]">
      {/* Sources panel */}
      {showSources && <SourcesPanel onClose={() => setShowSources(false)} />}

      {/* Trace list */}
      <div className="w-72 border-r border-[#1e2130] flex flex-col">
        <div className="flex items-center justify-between px-3 py-2 border-b border-[#1e2130]">
          <div className="flex items-center gap-2">
            <Activity size={14} className="text-violet-400" />
            <span className="text-sm font-semibold text-slate-200">Traces</span>
            <span className="text-xs bg-[#2a2d3e] text-slate-400 px-1.5 py-0.5 rounded-full">{traces.length}</span>
          </div>
          <div className="flex items-center gap-1">
            <button
              onClick={() => setShowSources(!showSources)}
              className={`p-1 transition-colors ${showSources ? "text-violet-400" : "text-slate-600 hover:text-slate-400"}`}
              title="Trace sources (OpenTelemetry, Jaeger, Grafana Tempo)"
            >
              <Settings size={13} />
            </button>
            <button onClick={clearTraces} className="p-1 text-slate-600 hover:text-red-400 transition-colors" title="Clear">
              <Trash2 size={13} />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto">
          {traces.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full text-center px-4 space-y-2">
              <Activity size={24} className="text-slate-700" />
              <p className="text-xs text-slate-600">Waiting for traces...</p>
              <p className="text-xs text-slate-700">Send OTLP traces to</p>
              <code className="text-xs text-violet-400 bg-[#1a1d27] px-2 py-1 rounded">http://localhost:4319</code>
              <p className="text-xs text-slate-700 mt-1">or connect Jaeger/Tempo via</p>
              <button onClick={() => setShowSources(true)} className="text-xs text-violet-400 hover:text-violet-300 underline underline-offset-2">
                Sources ⚙
              </button>
            </div>
          ) : (
            traces.map((t) => <TraceRow key={t.id} trace={t} />)
          )}
        </div>
      </div>

      {/* Waterfall */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {selectedTrace ? (
          <>
            {/* Header */}
            <div className="px-4 py-2 border-b border-[#1e2130] flex items-center justify-between shrink-0">
              <div>
                <span className="text-sm font-semibold text-slate-200">{selectedTrace.rootName}</span>
                <span className="ml-2 text-xs text-slate-500">{selectedTrace.durationMs}ms · {selectedTrace.spanCount} spans</span>
              </div>
              <div className="flex items-center gap-3">
                {/* View toggle */}
                <div className="flex items-center bg-[#1a1d27] border border-[#2a2d3e] rounded-lg overflow-hidden">
                  <button
                    onClick={() => setView("waterfall")}
                    className={`flex items-center gap-1.5 px-3 py-1.5 text-xs transition-colors ${
                      view === "waterfall" ? "bg-violet-600 text-white" : "text-slate-500 hover:text-slate-300"
                    }`}
                  >
                    <AlignLeft size={12} /> Waterfall
                  </button>
                  <button
                    onClick={() => setView("flow")}
                    className={`flex items-center gap-1.5 px-3 py-1.5 text-xs transition-colors ${
                      view === "flow" ? "bg-violet-600 text-white" : "text-slate-500 hover:text-slate-300"
                    }`}
                  >
                    <GitBranch size={12} /> Flow
                  </button>
                </div>
                <span className="text-xs font-mono text-slate-600">{selectedTrace.traceId.slice(0, 16)}…</span>
              </div>
            </div>

            {view === "waterfall" ? (
              <>
                {/* Column headers */}
                <div className="grid px-3 py-1 text-xs text-slate-600 uppercase tracking-wide border-b border-[#1e2130] shrink-0"
                  style={{ gridTemplateColumns: "192px 96px 1fr 64px" }}>
                  <span>Span</span>
                  <span>Service</span>
                  <span>Timeline</span>
                  <span className="text-right">Duration</span>
                </div>
                <div className="flex-1 overflow-y-auto">
                  {selectedTrace.spans.map((span, i) => (
                    <SpanBar key={span.spanId} span={span} totalMs={selectedTrace.durationMs} colorIdx={i} />
                  ))}
                </div>
                {selectedSpan && <SpanDetail span={selectedSpan} />}
              </>
            ) : (
              <div className="flex-1 flex flex-col overflow-hidden">
                <div className="flex-1 overflow-hidden">
                  <TraceFlowView />
                </div>
                {selectedSpan && <SpanDetail span={selectedSpan} />}
              </div>
            )}
          </>
        ) : (
          <div className="flex items-center justify-center h-full text-slate-600 text-sm">
            Select a trace to view the waterfall
          </div>
        )}
      </div>
    </div>
  );
}
