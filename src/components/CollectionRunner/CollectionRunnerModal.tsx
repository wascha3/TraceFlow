import { useState, useRef } from "react";
import { Collection, RequestRunResult, CollectionRunReport } from "../../types";
import { runCollection } from "../../services/collectionRunner";
import { useEnvStore } from "../../store/envStore";
import { X, Play, CheckCircle, XCircle, AlertCircle, Loader, Clock } from "lucide-react";

const METHOD_COLORS: Record<string, string> = {
  GET: "text-emerald-400", POST: "text-amber-400", PUT: "text-blue-400",
  PATCH: "text-purple-400", DELETE: "text-red-400",
};

function StatusIcon({ status }: { status: RequestRunResult["status"] }) {
  if (status === "running") return <Loader size={14} className="text-violet-400 animate-spin" />;
  if (status === "pass")    return <CheckCircle size={14} className="text-emerald-400" />;
  if (status === "fail")    return <XCircle size={14} className="text-red-400" />;
  if (status === "error")   return <AlertCircle size={14} className="text-orange-400" />;
  return <div className="w-3.5 h-3.5 rounded-full border border-[#3a3d4e]" />;
}

export default function CollectionRunnerModal({
  collection,
  onClose,
}: {
  collection: Collection;
  onClose: () => void;
}) {
  const { resolve } = useEnvStore();
  const [results, setResults] = useState<RequestRunResult[]>(
    collection.requests.map((r) => ({
      requestId: r.id, requestName: r.name,
      method: r.method, url: r.url, status: "pending",
    }))
  );
  const [report, setReport] = useState<CollectionRunReport | null>(null);
  const [running, setRunning] = useState(false);
  const abortRef = useRef(false);

  const start = async () => {
    if (running) return;
    abortRef.current = false;
    setRunning(true);
    setReport(null);
    setResults(collection.requests.map((r) => ({
      requestId: r.id, requestName: r.name,
      method: r.method, url: resolve(r.url) || r.url, status: "pending",
    })));

    const rep = await runCollection(collection, resolve, (result) => {
      setResults((prev) => prev.map((r) => r.requestId === result.requestId ? result : r));
    });

    setReport(rep);
    setRunning(false);
  };

  const allDone = results.every((r) => r.status !== "pending" && r.status !== "running");

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
      <div className="bg-[#12151f] border border-[#2a2d3e] rounded-xl shadow-2xl w-[640px] max-h-[80vh] flex flex-col overflow-hidden">

        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#1e2130]">
          <div>
            <h2 className="text-sm font-semibold text-slate-200">Run Collection</h2>
            <p className="text-xs text-slate-500 mt-0.5">{collection.name} · {collection.requests.length} request{collection.requests.length !== 1 ? "s" : ""}</p>
          </div>
          <button onClick={onClose} className="text-slate-500 hover:text-slate-300 transition-colors">
            <X size={16} />
          </button>
        </div>

        {/* Results list */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-2">
          {results.map((r) => (
            <div key={r.requestId} className={`flex items-start gap-3 px-3 py-2.5 rounded-lg border transition-all ${
              r.status === "pass" ? "border-emerald-500/20 bg-emerald-500/3"
              : r.status === "fail" ? "border-red-500/20 bg-red-500/3"
              : r.status === "error" ? "border-orange-500/20 bg-orange-500/3"
              : r.status === "running" ? "border-violet-500/30 bg-violet-500/5"
              : "border-[#2a2d3e]"
            }`}>
              <div className="mt-0.5 shrink-0"><StatusIcon status={r.status} /></div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span className={`font-mono text-xs font-bold shrink-0 ${METHOD_COLORS[r.method] ?? "text-slate-400"}`}>{r.method}</span>
                  <span className="text-xs text-slate-300 font-medium truncate">{r.requestName}</span>
                  {r.httpStatus && (
                    <span className={`text-xs font-mono ml-auto shrink-0 ${r.httpStatus < 300 ? "text-emerald-400" : "text-red-400"}`}>
                      {r.httpStatus}
                    </span>
                  )}
                  {r.duration && (
                    <span className="text-xs text-slate-600 flex items-center gap-1 shrink-0">
                      <Clock size={10} />{r.duration}ms
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-600 truncate mt-0.5">{r.url}</p>

                {/* Assertion results */}
                {r.responseAssertionResults && r.responseAssertionResults.length > 0 && (
                  <div className="mt-1.5 space-y-0.5">
                    {r.responseAssertionResults.map((ar) => (
                      <p key={ar.assertionId} className={`text-[11px] flex items-center gap-1.5 ${
                        ar.status === "pass" ? "text-emerald-400" : ar.status === "fail" ? "text-red-400" : "text-slate-600"
                      }`}>
                        <span>{ar.status === "pass" ? "✓" : ar.status === "fail" ? "✗" : "–"}</span>
                        <span>{ar.message}</span>
                      </p>
                    ))}
                  </div>
                )}
                {r.traceAssertionResults && r.traceAssertionResults.length > 0 && (
                  <div className="mt-1 space-y-0.5">
                    {r.traceAssertionResults.map((ar) => (
                      <p key={ar.assertionId} className={`text-[11px] flex items-center gap-1.5 ${
                        ar.status === "pass" ? "text-emerald-400" : ar.status === "fail" ? "text-red-400" : "text-slate-600"
                      }`}>
                        <span>{ar.status === "pass" ? "✓" : ar.status === "fail" ? "✗" : "–"}</span>
                        <span className="text-violet-400 shrink-0">⬡</span>
                        <span>{ar.message}</span>
                      </p>
                    ))}
                  </div>
                )}
                {r.error && <p className="text-[11px] text-orange-400 mt-1">{r.error}</p>}
              </div>
            </div>
          ))}
        </div>

        {/* Footer */}
        <div className="flex items-center gap-3 px-5 py-3 border-t border-[#1e2130]">
          {/* Summary */}
          {report && (
            <div className="flex items-center gap-4 text-xs flex-1">
              <span className="text-emerald-400 font-medium">✓ {report.passed} passed</span>
              <span className="text-red-400 font-medium">✗ {report.failed} failed</span>
              {report.errors > 0 && <span className="text-orange-400 font-medium">⚠ {report.errors} errors</span>}
              <span className="text-slate-600">{report.duration}ms total</span>
            </div>
          )}
          {!report && <div className="flex-1" />}

          <button onClick={onClose} className="px-3 py-1.5 text-xs text-slate-400 hover:text-slate-200 border border-[#2a2d3e] hover:border-[#3a3d4e] rounded transition-colors">
            Close
          </button>
          <button
            onClick={start}
            disabled={running}
            className="flex items-center gap-2 px-4 py-1.5 bg-violet-600 hover:bg-violet-500 disabled:opacity-50 disabled:cursor-not-allowed rounded text-xs text-white font-medium transition-colors"
          >
            {running ? <Loader size={12} className="animate-spin" /> : <Play size={12} />}
            {running ? "Running..." : allDone && report ? "Run again" : "Run all"}
          </button>
        </div>
      </div>
    </div>
  );
}
