/**
 * Workspace loader — reads .tf.yaml files from disk using Node.js fs
 * (no Tauri dependency)
 */

import { readdir, readFile } from "fs/promises";
import { join, resolve } from "path";
import { load } from "js-yaml";
import type { Collection, Request } from "./types.js";

function yamlToRequest(content: string, id: string): Request {
  const data = load(content) as Record<string, unknown>;
  return {
    id,
    name:    (data.name    as string)              ?? "Untitled",
    method:  (data.method  as Request["method"])   ?? "GET",
    url:     (data.url     as string)              ?? "",
    headers: (data.headers as Request["headers"])  ?? [{ key: "", value: "", enabled: true }],
    params:  (data.params  as Request["params"])   ?? [{ key: "", value: "", enabled: true }],
    body:    (data.body    as Request["body"])      ?? { type: "none", content: "" },
    auth:    (data.auth    as Request["auth"])      ?? { type: "none" },
    scripts: (data.scripts as Request["scripts"])  ?? { pre: "", post: "" },
    assertions:         (data.assertions         as Request["assertions"])         ?? [],
    responseAssertions: (data.responseAssertions as Request["responseAssertions"]) ?? [],
  };
}

export async function loadWorkspace(workspacePath: string): Promise<Collection[]> {
  const absPath = resolve(workspacePath);
  const collections: Collection[] = [];

  let entries: Awaited<ReturnType<typeof readdir>>;
  try {
    entries = await readdir(absPath, { withFileTypes: true });
  } catch {
    throw new Error(`Cannot read workspace: ${absPath}`);
  }

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const collectionPath = join(absPath, entry.name);
    const requests: Request[] = [];

    try {
      const files = await readdir(collectionPath, { withFileTypes: true });
      for (const file of files) {
        if (!file.name.endsWith(".tf.yaml")) continue;
        try {
          const content = await readFile(join(collectionPath, file.name), "utf-8");
          const id = file.name.replace(".tf.yaml", "");
          requests.push(yamlToRequest(content, id));
        } catch { /* skip unreadable */ }
      }
    } catch { /* skip unreadable dirs */ }

    collections.push({ id: entry.name, name: entry.name, requests });
  }

  return collections;
}

export function loadEnvVars(varsArg: string[]): Record<string, string> {
  const vars: Record<string, string> = {};
  for (const v of varsArg) {
    const idx = v.indexOf("=");
    if (idx === -1) continue;
    vars[v.slice(0, idx)] = v.slice(idx + 1);
  }
  return vars;
}
