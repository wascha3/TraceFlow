import { useState, useEffect, useRef } from "react";
import Sidebar from "./components/Sidebar/Sidebar";
import CollectionRunnerModal from "./components/CollectionRunner/CollectionRunnerModal";
import RequestPanel from "./components/RequestPanel/RequestPanel";
import ResponsePanel from "./components/ResponsePanel/ResponsePanel";
import TracePanel from "./components/TracePanel/TracePanel";
import ConsolePanel from "./components/ConsolePanel/ConsolePanel";
import WorkspaceSetup from "./components/WorkspaceSetup";
import { Activity, Send, Terminal, FolderOpen, FolderPlus, ChevronDown, Search, Clock } from "lucide-react";
import { Collection } from "./types";
import { useTraceStore } from "./store/traceStore";
import { useConsoleStore } from "./store/consoleStore";
import { useWorkspaceStore } from "./store/workspaceStore";
import EnvPanel from "./components/EnvPanel/EnvPanel";

type MainTab = "request" | "traces";

function WorkspaceMenu({ path }: { path: string }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const { openWorkspace, newWorkspace, setPath, recents } = useWorkspaceStore();
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) { setOpen(false); setSearch(""); }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open]);

  const filteredRecents = recents.filter((r) =>
    r.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="relative ml-2 border-l border-[#2a2d3e] pl-3" ref={ref}>
      <button
        onClick={() => setOpen(!open)}
        className="flex items-center gap-1 text-xs text-slate-600 hover:text-slate-400 transition-colors"
        title={path}
      >
        <FolderOpen size={11} />
        <span className="max-w-[120px] truncate">{path.split(/[\\/]/).pop()}</span>
        <ChevronDown size={10} className={`transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div className="absolute left-0 top-full mt-1 w-72 bg-[#12151f] border border-[#2a2d3e] rounded-lg shadow-xl z-50 overflow-hidden">
          {/* Search */}
          <div className="flex items-center gap-2 px-3 py-2 border-b border-[#1e2130]">
            <Search size={12} className="text-slate-600 shrink-0" />
            <input
              autoFocus
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search recent workspaces..."
              className="flex-1 bg-transparent text-xs text-slate-300 outline-none placeholder-slate-600"
            />
          </div>

          {/* Actions */}
          <div className="py-1 border-b border-[#1e2130]">
            <button
              onClick={() => { openWorkspace(); setOpen(false); setSearch(""); }}
              className="flex items-center gap-2.5 w-full px-3 py-2 text-xs text-slate-300 hover:bg-[#1e2130] transition-colors"
            >
              <FolderOpen size={13} className="text-violet-400 shrink-0" />
              <div className="text-left">
                <p className="font-medium">Open Workspace</p>
                <p className="text-slate-600">Browse for a folder</p>
              </div>
            </button>
            <button
              onClick={() => { newWorkspace(); setOpen(false); setSearch(""); }}
              className="flex items-center gap-2.5 w-full px-3 py-2 text-xs text-slate-300 hover:bg-[#1e2130] transition-colors"
            >
              <FolderPlus size={13} className="text-emerald-400 shrink-0" />
              <div className="text-left">
                <p className="font-medium">New Workspace</p>
                <p className="text-slate-600">Start fresh in a new folder</p>
              </div>
            </button>
          </div>

          {/* Recent workspaces */}
          {filteredRecents.length > 0 && (
            <div className="py-1 max-h-52 overflow-y-auto">
              <p className="px-3 py-1 text-[10px] text-slate-600 uppercase tracking-wide flex items-center gap-1">
                <Clock size={10} /> Recent
              </p>
              {filteredRecents.map((recent) => (
                <button
                  key={recent}
                  onClick={() => { setPath(recent); setOpen(false); setSearch(""); }}
                  className={`flex items-center gap-2 w-full px-3 py-1.5 text-xs transition-colors text-left ${
                    recent === path
                      ? "bg-violet-600/10 text-violet-400"
                      : "text-slate-400 hover:bg-[#1e2130] hover:text-slate-200"
                  }`}
                >
                  <FolderOpen size={12} className="shrink-0 opacity-50" />
                  <div className="min-w-0">
                    <p className="font-medium truncate">{recent.split(/[\\/]/).pop()}</p>
                    <p className="text-slate-600 truncate">{recent}</p>
                  </div>
                  {recent === path && <span className="ml-auto text-[10px] text-violet-500 shrink-0">active</span>}
                </button>
              ))}
            </div>
          )}

          {filteredRecents.length === 0 && search && (
            <p className="px-3 py-3 text-xs text-slate-600 text-center">No results for "{search}"</p>
          )}
        </div>
      )}
    </div>
  );
}

function useDragSplit(initial = 50, min = 20, max = 80) {
  const [pct, setPct] = useState(initial);
  const containerRef = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);

  const onMouseDown = () => { dragging.current = true; };

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (!dragging.current || !containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      const raw = ((e.clientY - rect.top) / rect.height) * 100;
      setPct(Math.min(max, Math.max(min, raw)));
    };
    const onUp = () => { dragging.current = false; };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => { window.removeEventListener("mousemove", onMove); window.removeEventListener("mouseup", onUp); };
  }, [min, max]);

  return { pct, containerRef, onMouseDown };
}

export default function App() {
  const [tab, setTab] = useState<MainTab>("request");
  const { traces, startListening } = useTraceStore();
  const { logs, open: consoleOpen, toggle: toggleConsole } = useConsoleStore();
  const { path: workspacePath, ready, init } = useWorkspaceStore();
  const errorCount = logs.filter((l) => l.level === "error").length;
  const { pct, containerRef, onMouseDown } = useDragSplit(50);
  const [runnerCollection, setRunnerCollection] = useState<Collection | null>(null);

  useEffect(() => { init(); startListening(); }, []);

  if (!ready) return <WorkspaceSetup />;
  if (!workspacePath) return <WorkspaceSetup />;

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[#0f1117]">
      <Sidebar onRunCollection={setRunnerCollection} />
      {runnerCollection && (
        <CollectionRunnerModal collection={runnerCollection} onClose={() => setRunnerCollection(null)} />
      )}

      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Top bar */}
        <header className="flex items-center px-4 py-0 bg-[#0f1117] border-b border-[#1e2130] shrink-0">
          <div className="flex items-center gap-2 py-2 mr-6">
            <div className="w-6 h-6 bg-gradient-to-br from-violet-500 to-indigo-600 rounded flex items-center justify-center">
              <span className="text-white text-xs font-bold">TF</span>
            </div>
            <span className="text-sm font-bold text-slate-200 tracking-tight">TraceFlow</span>
            <span className="text-xs text-slate-600 font-mono">v0.1.0-alpha</span>
            <WorkspaceMenu path={workspacePath} />
          </div>

          {/* Tabs */}
          <div className="flex h-full flex-1">
            <button
              onClick={() => setTab("request")}
              className={`flex items-center gap-2 px-4 py-3 text-sm border-b-2 transition-colors ${
                tab === "request"
                  ? "border-violet-500 text-violet-400"
                  : "border-transparent text-slate-500 hover:text-slate-300"
              }`}
            >
              <Send size={13} />
              Request
            </button>
            <button
              onClick={() => setTab("traces")}
              className={`flex items-center gap-2 px-4 py-3 text-sm border-b-2 transition-colors ${
                tab === "traces"
                  ? "border-violet-500 text-violet-400"
                  : "border-transparent text-slate-500 hover:text-slate-300"
              }`}
            >
              <Activity size={13} />
              Traces
              {traces.length > 0 && (
                <span className="text-xs bg-violet-600 text-white px-1.5 py-0.5 rounded-full">
                  {traces.length}
                </span>
              )}
            </button>
          </div>

          {/* Env selector */}
          <EnvPanel />

          {/* Console toggle */}
          <button
            onClick={toggleConsole}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded text-xs transition-colors ${
              consoleOpen
                ? "bg-[#2a2d3e] text-violet-400"
                : "text-slate-500 hover:text-slate-300"
            }`}
          >
            <Terminal size={13} />
            Console
            {errorCount > 0 && (
              <span className="text-xs bg-red-600 text-white px-1.5 py-0.5 rounded-full">
                {errorCount}
              </span>
            )}
          </button>
        </header>

        {/* Content */}
        <div className="flex-1 flex flex-col overflow-hidden">
          <div className="flex-1 overflow-hidden">
            {tab === "request" ? (
              <div className="flex flex-col h-full" ref={containerRef}>
                <div className="overflow-hidden" style={{ height: `${pct}%` }}>
                  <RequestPanel />
                </div>
                {/* Drag handle */}
                <div
                  onMouseDown={onMouseDown}
                  className="h-1 shrink-0 bg-[#1e2130] hover:bg-violet-500/50 cursor-row-resize transition-colors group relative"
                >
                  <div className="absolute inset-x-0 -top-1 -bottom-1" />
                </div>
                <div className="overflow-hidden flex-1">
                  <ResponsePanel />
                </div>
              </div>
            ) : (
              <TracePanel />
            )}
          </div>

          {/* Console drawer */}
          {consoleOpen && (
            <div className="h-48 shrink-0 overflow-hidden">
              <ConsolePanel />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
