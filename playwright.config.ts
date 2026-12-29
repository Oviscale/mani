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
  // The visual QA sweep sets its own viewport AND device pixel ratio per case,
  // so running it under both device projects ran all 41 cases twice at
  // identical, overridden settings: 82 cases and 16 minutes for 41 results.
  // It is excluded from those projects and gets one of its own.
  //
  // This is configuration, not a check inside the test. An earlier version
  // skipped on testInfo.project.name, which meant --project=mobile-390, or
  // renaming a project, skipped the whole sweep and exited green.
  projects: [
    {
      name: "desktop-chrome",
      testIgnore: /visual-qa\.spec\.ts/,
      use: { channel: "chrome", viewport: { width: 1280, height: 800 } },
    },
    {
      name: "mobile-390",
      testIgnore: /visual-qa\.spec\.ts/,
      use: { channel: "chrome", viewport: { width: 390, height: 844 } },
    },
    {
      name: "visual-qa",
      testMatch: /visual-qa\.spec\.ts/,
      // Four times the default. A case here navigates a DEPLOYED site, scrolls
      // the document to load every lazy image, waits for the network to settle
      // twice, and fetches each link it finds. At 30s, /search?q=Manchester and
      // /node/manchester - the two routes with the most images and links -
      // timed out at all four viewport-and-density combinations while every
      // other route passed. A timed-out case measured nothing and reported a
      // failure, which is the same defect as a case that measures nothing and
      // reports success.
      timeout: 120_000,
      use: { channel: "chrome" },
    },
  ],
});
