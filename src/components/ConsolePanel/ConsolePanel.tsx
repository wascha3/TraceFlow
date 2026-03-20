import { useState, useRef, useEffect } from "react";
import { useConsoleStore, LogLevel } from "../../store/consoleStore";
import { Terminal, Trash2, X } from "lucide-react";

const LEVEL_STYLES: Record<LogLevel, string> = {
  info:    "text-blue-400",
  success: "text-emerald-400",
  warn:    "text-amber-400",
  error:   "text-red-400",
  trace:   "text-violet-400",
  debug:   "text-slate-500",
};

const LEVEL_BADGE: Record<LogLevel, string> = {
  info:    "bg-blue-500/20 text-blue-400",
  success: "bg-emerald-500/20 text-emerald-400",
  warn:    "bg-amber-500/20 text-amber-400",
  error:   "bg-red-500/20 text-red-400",
  trace:   "bg-violet-500/20 text-violet-400",
  debug:   "bg-slate-500/20 text-slate-500",
};

type FilterGroup = "all" | "info" | "warn" | "error";

const FILTER_LEVELS: Record<FilterGroup, LogLevel[]> = {
  all:   ["info", "success", "warn", "error", "trace", "debug"],
  info:  ["info", "success", "debug", "trace"],
  warn:  ["warn"],
  error: ["error"],
};

const FILTER_LABELS: Record<FilterGroup, string> = {
  all:   "All",
  info:  "Info",
  warn:  "Warning",
  error: "Error",
};

const FILTER_ACTIVE: Record<FilterGroup, string> = {
  all:   "bg-[#2a2d3e] text-slate-300",
  info:  "bg-blue-500/20 text-blue-400",
  warn:  "bg-amber-500/20 text-amber-400",
  error: "bg-red-500/20 text-red-400",
};

function formatTime(ts: number): string {
  return new Date(ts).toTimeString().slice(0, 8);
}

export default function ConsolePanel() {
  const { logs, clear, setOpen } = useConsoleStore();
  const [filter, setFilter] = useState<FilterGroup>("all");
  const bottomRef = useRef<HTMLDivElement>(null);

  const visibleLogs = logs.filter((l) => FILTER_LEVELS[filter].includes(l.level));

  const countFor = (f: FilterGroup) =>
    f === "all" ? logs.length : logs.filter((l) => FILTER_LEVELS[f].includes(l.level)).length;

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [visibleLogs.length]);

  return (
    <div className="flex flex-col h-full bg-[#0c0e16] border-t border-[#1e2130]">
      {/* Header */}
      <div className="flex items-center gap-3 px-3 py-1.5 border-b border-[#1e2130] shrink-0">
        <div className="flex items-center gap-2">
          <Terminal size={13} className="text-violet-400" />
          <span className="text-xs font-semibold text-slate-300">Console</span>
        </div>

        {/* Filters */}
        <div className="flex items-center gap-1">
          {(["all", "info", "warn", "error"] as FilterGroup[]).map((f) => {
            const count = countFor(f);
            const isActive = filter === f;
            return (
              <button
                key={f}
                onClick={() => setFilter(f)}
                className={`flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium transition-colors ${
                  isActive ? FILTER_ACTIVE[f] : "text-slate-600 hover:text-slate-400"
                }`}
              >
                {FILTER_LABELS[f]}
                {count > 0 && (
                  <span className={`text-[10px] px-1 rounded-full ${isActive ? "bg-white/10" : "bg-[#2a2d3e]"}`}>
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="ml-auto flex items-center gap-1">
          <button onClick={clear} className="text-slate-600 hover:text-slate-400 p-1 transition-colors" title="Clear">
            <Trash2 size={12} />
          </button>
          <button onClick={() => setOpen(false)} className="text-slate-600 hover:text-slate-400 p-1 transition-colors">
            <X size={12} />
          </button>
        </div>
      </div>

      {/* Logs */}
      <div className="flex-1 overflow-y-auto font-mono text-xs">
        {visibleLogs.length === 0 ? (
          <div className="flex items-center justify-center h-full text-slate-700">
            {logs.length === 0 ? "No logs yet" : `No ${FILTER_LABELS[filter].toLowerCase()} logs`}
          </div>
        ) : (
          [...visibleLogs].reverse().map((log) => (
            <div
              key={log.id}
              className={`flex gap-3 px-3 py-1 border-b border-[#1a1d27] hover:bg-[#12151f] ${
                log.level === "error" ? "bg-red-500/5" : ""
              }`}
            >
              <span className="text-slate-600 shrink-0 select-none">{formatTime(log.timestamp)}</span>
              <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0 uppercase ${LEVEL_BADGE[log.level]}`}>
                {log.level}
              </span>
              <div className="min-w-0 flex-1">
                <span className={`${LEVEL_STYLES[log.level]} break-all`}>{log.message}</span>
                {log.detail && (
                  <pre className="text-slate-600 mt-0.5 whitespace-pre-wrap break-all text-[11px]">{log.detail}</pre>
                )}
              </div>
            </div>
          ))
        )}
        <div ref={bottomRef} />
      </div>
    </div>
  );
}
