import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests",
  use: { baseURL: "http://127.0.0.1:1421", viewport: { width: 410, height: 610 }, locale: "de-DE" },
  webServer: { command: "vite preview --host 127.0.0.1 --port 1421 --strictPort", port: 1421 },
  projects: [
    { name: "chromium", use: { browserName: "chromium" } },
    { name: "webkit", use: { browserName: "webkit" } },
    { name: "firefox", use: { browserName: "firefox" } },
  ],
});
