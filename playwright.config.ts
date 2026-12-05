import { defineConfig } from "@playwright/test";

const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:3000";

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 30_000,
  retries: 0,
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL,
    // Real installed Google Chrome, never the bundled Chromium.
    channel: "chrome",
    headless: true,
  },
  // Run against the production build, not `next dev`: the Turbopack dev server
  // mis-resolves a pages-router manifest in a linked git worktree and crashes on
  // start. `next build --webpack` + `next start` is the deployment artifact anyway,
  // so E2E exercises what ships. Set E2E_BASE_URL to test an already-running server.
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : { command: "npm run build && npm run start", url: baseURL, reuseExistingServer: true, timeout: 240_000 },
  projects: [
    { name: "desktop-chrome", use: { channel: "chrome", viewport: { width: 1280, height: 800 } } },
    { name: "mobile-390", use: { channel: "chrome", viewport: { width: 390, height: 844 } } },
  ],
});
