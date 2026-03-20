import { defineConfig } from "vitest/config";
import { resolve } from "path";

export default defineConfig({
  resolve: {
    alias: {
      "@tauri-apps/api/core":     resolve(__dirname, "src/test/mocks/tauri-core.ts"),
      "@tauri-apps/api/event":    resolve(__dirname, "src/test/mocks/tauri-event.ts"),
      "@tauri-apps/plugin-dialog":resolve(__dirname, "src/test/mocks/tauri-dialog.ts"),
      "@tauri-apps/plugin-fs":    resolve(__dirname, "src/test/mocks/tauri-fs.ts"),
      "@tauri-apps/plugin-opener":resolve(__dirname, "src/test/mocks/tauri-opener.ts"),
    },
  },
  test: {
    environment: "node",
    globals: true,
    include: ["src/test/e2e/**/*.e2e.test.ts"],
    testTimeout: 30_000,
    hookTimeout: 15_000,
    setupFiles: [],
  },
});
