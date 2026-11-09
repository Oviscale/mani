import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  // Next 16 otherwise appends an auto-generated block to the hand-written AGENTS.md on dev/build.
  agentRules: false,
};

export default nextConfig;
