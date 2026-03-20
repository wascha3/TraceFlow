import { useState } from "react";
import { useRequestStore } from "../../store/requestStore";

const STATUS_COLOR: Record<string, string> = {
  "1": "text-blue-400 bg-blue-400/10",
  "2": "text-emerald-400 bg-emerald-400/10",
  "3": "text-amber-400 bg-amber-400/10",
  "4": "text-red-400 bg-red-400/10",
  "5": "text-red-500 bg-red-500/10",
};

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

function formatJson(text: string): string {
  try {
    return JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    return text;
  }
}

const TABS = ["Body", "Headers"] as const;

export default function ResponsePanel() {
  const { response, loading } = useRequestStore();
  const [tab, setTab] = useState<"Body" | "Headers">("Body");

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full bg-[#0c0e16] text-slate-500">
        <div className="text-center space-y-3">
          <div className="w-8 h-8 border-2 border-violet-500 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm">Sending request...</p>
        </div>
      </div>
    );
  }

  if (!response) {
    return (
      <div className="flex items-center justify-center h-full bg-[#0c0e16] text-slate-600">
        <div className="text-center space-y-2">
          <div className="text-4xl">→</div>
          <p className="text-sm">Send a request to see the response</p>
        </div>
      </div>
    );
  }

  const statusClass = STATUS_COLOR[String(response.status)[0]] ?? "text-slate-400 bg-slate-400/10";
  const formattedBody = formatJson(response.body);

  return (
    <div className="flex flex-col h-full bg-[#0c0e16]">
      {/* Status bar */}
      <div className="flex items-center gap-4 px-4 py-3 border-b border-[#1e2130]">
        <span className={`px-2.5 py-0.5 rounded-full text-sm font-bold font-mono ${statusClass}`}>
          {response.status || "ERR"} {response.statusText}
        </span>
        <span className="text-xs text-slate-500">{response.duration}ms</span>
        <span className="text-xs text-slate-500">{formatBytes(response.size)}</span>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-[#1e2130] px-4 gap-1">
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
            {t === "Headers" && (
              <span className="ml-1.5 text-xs bg-[#2a2d3e] text-slate-400 px-1.5 py-0.5 rounded-full">
                {Object.keys(response.headers).length}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Content */}
      <div className="flex-1 overflow-auto p-4">
        {tab === "Body" && (
          <pre className="font-mono text-xs text-slate-300 whitespace-pre-wrap break-words leading-relaxed">
            {formattedBody}
          </pre>
        )}
        {tab === "Headers" && (
          <div className="space-y-1">
            {Object.entries(response.headers).map(([k, v]) => (
              <div key={k} className="grid grid-cols-[200px_1fr] gap-3 text-xs py-1 border-b border-[#1e2130]">
                <span className="text-violet-400 font-mono">{k}</span>
                <span className="text-slate-300 font-mono break-all">{v}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
