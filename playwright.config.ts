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
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : { command: "npm run dev", url: baseURL, reuseExistingServer: false, timeout: 120_000 },
  projects: [
    { name: "desktop-chrome", use: { channel: "chrome", viewport: { width: 1280, height: 800 } } },
    { name: "mobile-390", use: { channel: "chrome", viewport: { width: 390, height: 844 } } },
  ],
});
