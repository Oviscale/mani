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
  };
}
