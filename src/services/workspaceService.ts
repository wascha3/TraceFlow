import {
  readTextFile,
  writeTextFile,
  readDir,
  mkdir,
  remove,
  exists,
} from "@tauri-apps/plugin-fs";
import { open } from "@tauri-apps/plugin-dialog";
import { dump, load } from "js-yaml";
import { Collection, Request } from "../types";

const SEP = "/";

function sanitize(name: string): string {
  return name.replace(/[<>:"/\\|?*]/g, "_").trim();
}

function requestToYaml(req: Request): string {
  return dump({
    name: req.name,
    method: req.method,
    url: req.url,
    headers: req.headers.filter((h) => h.key),
    params: req.params.filter((p) => p.key),
    body: req.body,
    auth: req.auth,
    scripts: req.scripts,
  }, { indent: 2 });
}

function yamlToRequest(content: string, id: string): Request {
  const data = load(content) as Record<string, unknown>;
  return {
    id,
    name: data.name as string ?? "Untitled",
    method: (data.method as Request["method"]) ?? "GET",
    url: (data.url as string) ?? "",
    headers: (data.headers as Request["headers"]) ?? [{ key: "", value: "", enabled: true }],
    params: (data.params as Request["params"]) ?? [{ key: "", value: "", enabled: true }],
    body: (data.body as Request["body"]) ?? { type: "none", content: "" },
    auth: (data.auth as Request["auth"]) ?? { type: "none" },
    scripts: (data.scripts as Request["scripts"]) ?? { pre: "", post: "" },
  };
}

// ── Workspace path persistence ────────────────────────────────────────────────

const WORKSPACE_KEY = "traceflow:workspace";

export function getSavedWorkspace(): string | null {
  return localStorage.getItem(WORKSPACE_KEY);
}

export function saveWorkspacePath(path: string) {
  localStorage.setItem(WORKSPACE_KEY, path);
}

// ── Pick workspace folder ─────────────────────────────────────────────────────

export async function pickWorkspaceFolder(): Promise<string | null> {
  const result = await open({ directory: true, title: "Select TraceFlow Workspace" });
  if (!result || Array.isArray(result)) return null;
  return result;
}

// ── Load all collections from disk ────────────────────────────────────────────

export async function loadWorkspace(workspacePath: string): Promise<Collection[]> {
  const collections: Collection[] = [];

  try {
    const entries = await readDir(workspacePath);

    for (const entry of entries) {
      if (!entry.isDirectory) continue;

      const collectionPath = `${workspacePath}${SEP}${entry.name}`;
      const requests: Request[] = [];

      try {
        const files = await readDir(collectionPath);
        for (const file of files) {
          if (!file.name?.endsWith(".tf.yaml")) continue;
          try {
            const content = await readTextFile(`${collectionPath}${SEP}${file.name}`);
            const id = file.name.replace(".tf.yaml", "");
            requests.push(yamlToRequest(content, id));
          } catch {
            // skip unreadable files
          }
        }
      } catch {
        // skip unreadable dirs
      }

      collections.push({
        id: entry.name!,
        name: entry.name!,
        requests,
      });
    }
  } catch (e) {
    console.error("[TraceFlow] Failed to load workspace:", e);
  }

  return collections;
}

// ── Save a single request to disk ─────────────────────────────────────────────

export async function saveRequest(
  workspacePath: string,
  collectionName: string,
  req: Request
): Promise<void> {
  const collectionPath = `${workspacePath}${SEP}${sanitize(collectionName)}`;
  const filePath = `${collectionPath}${SEP}${req.id}.tf.yaml`;

  const dirExists = await exists(collectionPath);
  if (!dirExists) await mkdir(collectionPath, { recursive: true });

  await writeTextFile(filePath, requestToYaml(req));
}

// ── Delete a request file ─────────────────────────────────────────────────────

export async function deleteRequestFile(
  workspacePath: string,
  collectionName: string,
  requestId: string
): Promise<void> {
  const filePath = `${workspacePath}${SEP}${sanitize(collectionName)}${SEP}${requestId}.tf.yaml`;
  try {
    await remove(filePath);
  } catch {
    // ignore if already gone
  }
}

// ── Create collection folder ──────────────────────────────────────────────────

export async function createCollectionDir(
  workspacePath: string,
  collectionName: string
): Promise<void> {
  await mkdir(`${workspacePath}${SEP}${sanitize(collectionName)}`, { recursive: true });
}

// ── Delete collection folder ──────────────────────────────────────────────────

export async function deleteCollectionDir(
  workspacePath: string,
  collectionName: string
): Promise<void> {
  try {
    await remove(`${workspacePath}${SEP}${sanitize(collectionName)}`, { recursive: true });
  } catch {
    // ignore
  }
}
