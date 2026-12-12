import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";

export default defineConfig({
  css: { postcss: { plugins: [] } },
  server: {
    host: "127.0.0.1",
    fs: { allow: [".", fileURLToPath(new URL("../src/config/client/date-utils.ts", import.meta.url))] },
  },
  build: { target: ["es2021", "safari15"] },
});
