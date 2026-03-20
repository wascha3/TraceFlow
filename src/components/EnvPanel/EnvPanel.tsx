import { useState, useRef, useEffect } from "react";
import { useEnvStore } from "../../store/envStore";
import { EnvVariable } from "../../types";
import { Plus, Trash2, ChevronDown, Globe, X, Eye, EyeOff } from "lucide-react";

function VarRow({ variable, onChange, onDelete }: {
  variable: EnvVariable;
  onChange: (v: EnvVariable) => void;
  onDelete: () => void;
}) {
  const [showSecret, setShowSecret] = useState(false);

  return (
    <div className="grid grid-cols-[16px_1fr_1fr_24px_24px] gap-1.5 items-center group">
      <input
        type="checkbox"
        checked={variable.enabled}
        onChange={(e) => onChange({ ...variable, enabled: e.target.checked })}
        className="accent-violet-500"
      />
      <input
        value={variable.key}
        onChange={(e) => onChange({ ...variable, key: e.target.value })}
        placeholder="Variable"
        className="bg-[#1a1d27] border border-[#2a2d3e] rounded px-2 py-1 text-xs text-slate-300 outline-none focus:border-violet-500/50"
      />
      <div className="relative">
        <input
          type={variable.secret && !showSecret ? "password" : "text"}
          value={variable.value}
          onChange={(e) => onChange({ ...variable, value: e.target.value })}
          placeholder="Value"
          className="w-full bg-[#1a1d27] border border-[#2a2d3e] rounded px-2 py-1 text-xs text-slate-300 outline-none focus:border-violet-500/50"
        />
      </div>
      <button
        onClick={() => {
          if (variable.secret) setShowSecret(false);
          onChange({ ...variable, secret: !variable.secret });
        }}
        title={variable.secret ? "Secret (click to toggle)" : "Mark as secret"}
        className={`transition-colors ${variable.secret ? "text-amber-400" : "text-slate-600 opacity-0 group-hover:opacity-100"}`}
      >
        {variable.secret && !showSecret ? <EyeOff size={13} /> : <Eye size={13} />}
      </button>
      <button
        onClick={onDelete}
        className="text-slate-600 hover:text-red-400 opacity-0 group-hover:opacity-100 transition-opacity"
      >
        <Trash2 size={13} />
      </button>
    </div>
  );
}

export default function EnvPanel() {
  const { environments, activeEnvId, addEnvironment, deleteEnvironment, setActiveEnv, updateVariable, renameEnvironment } = useEnvStore();
  const [open, setOpen] = useState(false);
  const [editingEnvId, setEditingEnvId] = useState<string | null>(null);
  const [newEnvName, setNewEnvName] = useState("");
  const [showAddEnv, setShowAddEnv] = useState(false);
  const dropRef = useRef<HTMLDivElement>(null);

  const activeEnv = environments.find((e) => e.id === activeEnvId);

  // Close on outside click
  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (dropRef.current && !dropRef.current.contains(e.target as Node)) {
        setOpen(false);
        setEditingEnvId(null);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open]);

  const addVar = (envId: string) => {
    const env = environments.find((e) => e.id === envId);
    if (!env) return;
    updateVariable(envId, [...env.variables, { key: "", value: "", enabled: true, secret: false }]);
  };

  const updateVar = (envId: string, idx: number, v: EnvVariable) => {
    const env = environments.find((e) => e.id === envId);
    if (!env) return;
    const vars = env.variables.map((existing, i) => i === idx ? v : existing);
    updateVariable(envId, vars);
  };

  const deleteVar = (envId: string, idx: number) => {
    const env = environments.find((e) => e.id === envId);
    if (!env) return;
    updateVariable(envId, env.variables.filter((_, i) => i !== idx));
  };

  const handleAddEnv = () => {
    if (!newEnvName.trim()) return;
    addEnvironment(newEnvName.trim());
    setNewEnvName("");
    setShowAddEnv(false);
  };

  return (
    <div className="relative" ref={dropRef}>
      {/* Trigger button */}
      <button
        onClick={() => setOpen(!open)}
        className={`flex items-center gap-1.5 px-3 py-1.5 rounded text-xs transition-colors border ${
          open || activeEnvId
            ? "bg-[#2a2d3e] text-violet-400 border-violet-500/30"
            : "text-slate-500 hover:text-slate-300 border-transparent"
        }`}
      >
        <Globe size={13} />
        <span className="max-w-[100px] truncate">{activeEnv?.name ?? "No env"}</span>
        <ChevronDown size={11} className={`transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {/* Dropdown panel */}
      {open && (
        <div className="absolute right-0 top-full mt-1 w-[480px] bg-[#12151f] border border-[#2a2d3e] rounded-xl shadow-2xl z-50 overflow-hidden">
          {/* Env list + selector */}
          <div className="border-b border-[#1e2130] p-3 flex items-center gap-2 flex-wrap">
            <button
              onClick={() => { setActiveEnv(null); setEditingEnvId(null); }}
              className={`px-2.5 py-1 rounded text-xs border transition-colors ${
                !activeEnvId
                  ? "bg-violet-600/20 border-violet-500/50 text-violet-400"
                  : "border-[#2a2d3e] text-slate-500 hover:text-slate-300"
              }`}
            >
              None
            </button>
            {environments.map((env) => (
              <button
                key={env.id}
                onClick={() => { setActiveEnv(env.id); setEditingEnvId(env.id); }}
                className={`px-2.5 py-1 rounded text-xs border transition-colors ${
                  activeEnvId === env.id
                    ? "bg-violet-600/20 border-violet-500/50 text-violet-400"
                    : "border-[#2a2d3e] text-slate-500 hover:text-slate-300"
                }`}
              >
                {env.name}
              </button>
            ))}
            <button
              onClick={() => setShowAddEnv(true)}
              className="px-2.5 py-1 rounded text-xs border border-dashed border-[#2a2d3e] text-slate-600 hover:text-slate-400 hover:border-slate-500 transition-colors flex items-center gap-1"
            >
              <Plus size={11} /> New
            </button>
          </div>

          {/* New env input */}
          {showAddEnv && (
            <div className="p-3 border-b border-[#1e2130] flex items-center gap-2">
              <input
                autoFocus
                value={newEnvName}
                onChange={(e) => setNewEnvName(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") handleAddEnv(); if (e.key === "Escape") setShowAddEnv(false); }}
                placeholder="Environment name..."
                className="flex-1 bg-[#1a1d27] border border-[#2a2d3e] rounded px-2 py-1 text-sm text-slate-200 outline-none focus:border-violet-500"
              />
              <button onClick={handleAddEnv} className="px-2 py-1 bg-violet-600 hover:bg-violet-500 rounded text-xs text-white">Add</button>
              <button onClick={() => setShowAddEnv(false)} className="text-slate-600 hover:text-slate-400"><X size={14} /></button>
            </div>
          )}

          {/* Variables editor for selected env */}
          {editingEnvId && (() => {
            const env = environments.find((e) => e.id === editingEnvId);
            if (!env) return null;
            return (
              <div className="p-3 space-y-2 max-h-72 overflow-y-auto">
                <div className="flex items-center justify-between mb-2">
                  <input
                    value={env.name}
                    onChange={(e) => renameEnvironment(env.id, e.target.value)}
                    className="bg-transparent text-sm font-semibold text-slate-200 outline-none border-b border-transparent focus:border-[#3a3d4e]"
                  />
                  <button
                    onClick={() => { deleteEnvironment(env.id); setEditingEnvId(null); }}
                    className="text-slate-600 hover:text-red-400 transition-colors"
                    title="Delete environment"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>

                {/* Header row */}
                <div className="grid grid-cols-[16px_1fr_1fr_24px_24px] gap-1.5 text-xs text-slate-600 uppercase tracking-wide px-0.5">
                  <span />
                  <span>Variable</span>
                  <span>Value</span>
                  <span />
                  <span />
                </div>

                {env.variables.map((v, i) => (
                  <VarRow
                    key={i}
                    variable={v}
                    onChange={(updated) => updateVar(env.id, i, updated)}
                    onDelete={() => deleteVar(env.id, i)}
                  />
                ))}

                <button
                  onClick={() => addVar(env.id)}
                  className="flex items-center gap-1.5 text-xs text-slate-600 hover:text-violet-400 transition-colors pt-1"
                >
                  <Plus size={12} /> Add variable
                </button>
              </div>
            );
          })()}

          {!editingEnvId && environments.length > 0 && (
            <div className="p-3 text-xs text-slate-600">
              Select an environment above to edit its variables.
            </div>
          )}

          {environments.length === 0 && !showAddEnv && (
            <div className="p-4 text-center">
              <p className="text-sm text-slate-500">No environments yet</p>
              <p className="text-xs text-slate-600 mt-1">Create one to use <code className="text-violet-400">{"{{variables}}"}</code> in your requests</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
