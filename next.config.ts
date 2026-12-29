import type { NextConfig } from "next";
import { requireGate } from "./scripts/ovi-build-gate.cjs";

// Production builds run the app's test script first (scripts/ovi-build-gate.cjs).
export default function nextConfig(phase: string): NextConfig {
  requireGate(process.cwd(), phase);
  return {
    poweredByHeader: false,
    reactStrictMode: true,
    // Next 16 otherwise appends an auto-generated block to the hand-written AGENTS.md on dev/build.
    agentRules: false,
    // agentRules does not cover the upgrade block: `next dev` kept writing a
    // "nextjs-agent-upgrade" section into AGENTS.md telling an agent to follow
    // the CLI's own upgrade reminders. experimental.agentUpgrade is the switch
    // that governs both the reminders and that block (node_modules/next/dist/
    // docs/app/api-reference/config/next-config-js/agentUpgrade.md).
    experimental: { agentUpgrade: false },
  };
}
