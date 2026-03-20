import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { resolve } from "path";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@tauri-apps/api/core": resolve(__dirname, "src/test/mocks/tauri-core.ts"),
      "@tauri-apps/api/event": resolve(__dirname, "src/test/mocks/tauri-event.ts"),
      "@tauri-apps/plugin-dialog": resolve(__dirname, "src/test/mocks/tauri-dialog.ts"),
      "@tauri-apps/plugin-fs": resolve(__dirname, "src/test/mocks/tauri-fs.ts"),
      "@tauri-apps/plugin-opener": resolve(__dirname, "src/test/mocks/tauri-opener.ts"),
    },
  },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
    exclude: ["**/node_modules/**", "**/e2e/**"],
    css: false,
  },
});
