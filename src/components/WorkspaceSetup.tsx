import { useWorkspaceStore } from "../store/workspaceStore";
import { FolderOpen, FolderPlus, GitBranch } from "lucide-react";

export default function WorkspaceSetup() {
  const { openWorkspace, newWorkspace, loading } = useWorkspaceStore();

  if (loading) {
    return (
      <div className="flex items-center justify-center h-screen bg-[#0f1117]">
        <div className="text-center space-y-3">
          <div className="w-8 h-8 border-2 border-violet-500 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm text-slate-500">Loading workspace...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-center justify-center h-screen bg-[#0f1117]">
      <div className="text-center space-y-8 max-w-md px-6">
        {/* Logo */}
        <div className="space-y-3">
          <div className="w-16 h-16 bg-gradient-to-br from-violet-500 to-indigo-600 rounded-2xl flex items-center justify-center mx-auto shadow-lg shadow-violet-500/20">
            <GitBranch size={28} className="text-white" />
          </div>
          <h1 className="text-2xl font-bold text-slate-100">Welcome to TraceFlow</h1>
          <p className="text-sm text-slate-500">
            Choose a folder on your machine to store your collections.<br/>
            Like Bruno, everything is saved as files — 100% git-friendly.
          </p>
        </div>

        {/* Actions */}
        <div className="flex flex-col gap-3">
          <button
            onClick={openWorkspace}
            className="flex items-center gap-3 px-5 py-3.5 bg-violet-600 hover:bg-violet-500 rounded-xl text-white font-medium transition-colors"
          >
            <FolderOpen size={18} />
            <div className="text-left">
              <p className="text-sm font-semibold">Open Workspace</p>
              <p className="text-xs text-violet-200">Load an existing TraceFlow folder</p>
            </div>
          </button>

          <button
            onClick={newWorkspace}
            className="flex items-center gap-3 px-5 py-3.5 bg-[#1a1d27] hover:bg-[#2a2d3e] border border-[#2a2d3e] rounded-xl text-slate-300 font-medium transition-colors"
          >
            <FolderPlus size={18} />
            <div className="text-left">
              <p className="text-sm font-semibold">New Workspace</p>
              <p className="text-xs text-slate-500">Start fresh in a new folder</p>
            </div>
          </button>
        </div>

        <p className="text-xs text-slate-700">
          Collections are stored as <code className="text-violet-500">.tf.yaml</code> files — edit them in VS Code, commit with git.
        </p>
      </div>
    </div>
  );
}
