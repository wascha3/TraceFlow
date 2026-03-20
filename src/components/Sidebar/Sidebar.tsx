import { useState } from "react";
import { useRequestStore } from "../../store/requestStore";
import { Collection, Request } from "../../types";
import { ChevronDown, ChevronRight, Plus, Folder, FileText, Trash2, Save, FolderOpen, Search, X, Play } from "lucide-react";
import { saveCollectionToFile, loadCollectionFromFile } from "../../services/collectionFile";

const METHOD_COLORS: Record<string, string> = {
  GET: "text-emerald-400",
  POST: "text-amber-400",
  PUT: "text-blue-400",
  PATCH: "text-purple-400",
  DELETE: "text-red-400",
  HEAD: "text-gray-400",
  OPTIONS: "text-gray-400",
};

function RequestItem({ req, collectionId }: { req: Request; collectionId: string }) {
  const { setActiveRequest, deleteRequest, activeRequest } = useRequestStore();
  const isActive = activeRequest.id === req.id;

  return (
    <div
      className={`flex items-center justify-between px-3 py-1.5 rounded cursor-pointer group text-sm ${
        isActive ? "bg-[#2a2d3e]" : "hover:bg-[#1e2130]"
      }`}
      onClick={() => setActiveRequest(req)}
    >
      <div className="flex items-center gap-2 min-w-0">
        <span className={`font-mono text-xs font-bold shrink-0 ${METHOD_COLORS[req.method]}`}>
          {req.method}
        </span>
        <span className="truncate text-slate-300">{req.name}</span>
      </div>
      <button
        className="opacity-0 group-hover:opacity-100 text-slate-500 hover:text-red-400 transition-opacity"
        onClick={(e) => { e.stopPropagation(); deleteRequest(collectionId, req.id); }}
      >
        <Trash2 size={13} />
      </button>
    </div>
  );
}

function CollectionItem({ collection, search, onRun }: { collection: Collection; search: string; onRun: (c: Collection) => void }) {
  const [open, setOpen] = useState(true);
  const { addRequest, deleteCollection } = useRequestStore();

  const filteredRequests = search
    ? collection.requests.filter(
        (r) =>
          r.name.toLowerCase().includes(search.toLowerCase()) ||
          r.url.toLowerCase().includes(search.toLowerCase()) ||
          r.method.toLowerCase().includes(search.toLowerCase())
      )
    : collection.requests;

  // Hide collection entirely if search active and no matching requests
  if (search && filteredRequests.length === 0) return null;

  return (
    <div className="mb-1">
      <div
        className="flex items-center justify-between px-2 py-1.5 rounded hover:bg-[#1e2130] cursor-pointer group"
        onClick={() => setOpen(!open)}
      >
        <div className="flex items-center gap-1.5 text-slate-300 text-sm font-medium min-w-0">
          {open ? <ChevronDown size={14} className="shrink-0" /> : <ChevronRight size={14} className="shrink-0" />}
          <Folder size={14} className="text-amber-400 shrink-0" />
          <span className="truncate">{collection.name}</span>
          <span className="text-xs text-slate-600 shrink-0">({collection.requests.length})</span>
        </div>
        <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
          <button
            className="text-slate-500 hover:text-blue-400 p-0.5"
            onMouseDown={(e) => { e.stopPropagation(); saveCollectionToFile(collection); }}
            title="Save to file"
          >
            <Save size={13} />
          </button>
          <button
            className="text-slate-500 hover:text-violet-400 p-0.5"
            onClick={(e) => { e.stopPropagation(); onRun(collection); }}
            title="Run collection"
          >
            <Play size={13} />
          </button>
          <button
            className="text-slate-500 hover:text-emerald-400 p-0.5"
            onClick={(e) => { e.stopPropagation(); addRequest(collection.id); }}
            title="Add request"
          >
            <Plus size={13} />
          </button>
          <button
            className="text-slate-500 hover:text-red-400 p-0.5"
            onClick={(e) => { e.stopPropagation(); deleteCollection(collection.id); }}
            title="Delete collection"
          >
            <Trash2 size={13} />
          </button>
        </div>
      </div>

      {(open || search) && (
        <div className="ml-3 pl-2 border-l border-[#2a2d3e] mt-0.5 space-y-0.5">
          {filteredRequests.length === 0 ? (
            <p className="text-xs text-slate-600 px-2 py-1">No requests yet</p>
          ) : (
            filteredRequests.map((req) => (
              <RequestItem key={req.id} req={req} collectionId={collection.id} />
            ))
          )}
        </div>
      )}
    </div>
  );
}

export default function Sidebar({ onRunCollection }: { onRunCollection: (c: Collection) => void }) {
  const { collections, addCollection, addLoadedCollection } = useRequestStore();
  const [showInput, setShowInput] = useState(false);
  const [newName, setNewName] = useState("");
  const [search, setSearch] = useState("");

  const handleAdd = () => {
    if (newName.trim()) {
      addCollection(newName.trim());
      setNewName("");
      setShowInput(false);
    }
  };

  const handleLoad = async () => {
    const collection = await loadCollectionFromFile();
    if (collection) addLoadedCollection(collection);
  };

  return (
    <aside className="w-64 bg-[#12151f] border-r border-[#1e2130] flex flex-col h-full">
      {/* Header */}
      <div className="px-3 py-3 border-b border-[#1e2130] flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-5 h-5 bg-gradient-to-br from-violet-500 to-indigo-600 rounded flex items-center justify-center">
            <FileText size={11} className="text-white" />
          </div>
          <span className="text-sm font-semibold text-slate-200">Collections</span>
        </div>
        <div className="flex items-center gap-2">
          <button className="text-slate-500 hover:text-blue-400 transition-colors" onClick={handleLoad} title="Open from file">
            <FolderOpen size={15} />
          </button>
          <button className="text-slate-500 hover:text-violet-400 transition-colors" onClick={() => setShowInput(true)} title="New collection">
            <Plus size={16} />
          </button>
        </div>
      </div>

      {/* Search */}
      <div className="px-3 py-2 border-b border-[#1e2130]">
        <div className="flex items-center gap-2 bg-[#1e2130] border border-[#2a2d3e] rounded px-2 py-1 focus-within:border-violet-500/50">
          <Search size={12} className="text-slate-600 shrink-0" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search requests..."
            className="flex-1 bg-transparent text-sm text-slate-300 outline-none placeholder-slate-600"
          />
          {search && (
            <button onClick={() => setSearch("")} className="text-slate-600 hover:text-slate-400">
              <X size={12} />
            </button>
          )}
        </div>
      </div>

      {/* New collection input */}
      {showInput && (
        <div className="px-3 py-2 border-b border-[#1e2130]">
          <input
            autoFocus
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") handleAdd(); if (e.key === "Escape") setShowInput(false); }}
            placeholder="Collection name..."
            className="w-full bg-[#1e2130] border border-[#2a2d3e] rounded px-2 py-1 text-sm text-slate-200 outline-none focus:border-violet-500"
          />
        </div>
      )}

      {/* Collections list */}
      <div className="flex-1 overflow-y-auto px-2 py-2 space-y-0.5">
        {collections.length === 0 ? (
          <p className="text-xs text-slate-600 text-center py-4">No collections yet</p>
        ) : (
          collections.map((c) => (
            <CollectionItem key={c.id} collection={c} search={search} onRun={onRunCollection} />
          ))
        )}
      </div>
    </aside>
  );
}
