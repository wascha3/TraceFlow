import { readTextFile, writeTextFile } from "@tauri-apps/plugin-fs";
import { save, open } from "@tauri-apps/plugin-dialog";
import { dump, load } from "js-yaml";
import { Collection } from "../types";

export async function saveCollectionToFile(collection: Collection): Promise<string | null> {
  try {
    const filePath = await save({
      title: "Save Collection",
      defaultPath: `${collection.name}.tf.yaml`,
      filters: [{ name: "TraceFlow Collection", extensions: ["tf.yaml", "yaml"] }],
    });

    if (!filePath) return null;

    const yaml = dump({
      name: collection.name,
      version: "1",
      requests: collection.requests.map((r) => ({
        id: r.id,
        name: r.name,
        method: r.method,
        url: r.url,
        headers: r.headers.filter((h) => h.key),
        params: r.params.filter((p) => p.key),
        body: r.body,
      })),
    }, { indent: 2 });

    await writeTextFile(filePath, yaml);
    return filePath;
  } catch (err) {
    console.error("[TraceFlow] saveCollectionToFile error:", err);
    return null;
  }
}

export async function loadCollectionFromFile(): Promise<Collection | null> {
  try {
    const filePath = await open({
      title: "Open Collection",
      multiple: false,
      filters: [{ name: "TraceFlow Collection", extensions: ["tf.yaml", "yaml"] }],
    });

    if (!filePath || Array.isArray(filePath)) return null;

    const content = await readTextFile(filePath);
    const data = load(content) as Record<string, unknown>;

    return {
      id: crypto.randomUUID(),
      name: data.name as string,
      requests: (data.requests as Array<Record<string, unknown>>).map((r) => ({
        id: (r.id as string) ?? crypto.randomUUID(),
        name: r.name as string,
        method: r.method as Collection["requests"][0]["method"],
        url: r.url as string,
        headers: (r.headers as Collection["requests"][0]["headers"]) ?? [{ key: "", value: "", enabled: true }],
        params: (r.params as Collection["requests"][0]["params"]) ?? [{ key: "", value: "", enabled: true }],
        body: (r.body as Collection["requests"][0]["body"]) ?? { type: "none", content: "" },
        auth: (r.auth as Collection["requests"][0]["auth"]) ?? { type: "none" },
        scripts: (r.scripts as Collection["requests"][0]["scripts"]) ?? { pre: "", post: "" },
      })),
    };
  } catch (err) {
    console.error("[TraceFlow] loadCollectionFromFile error:", err);
    return null;
  }
}
