import type { MetadataRoute } from "next";
import { publicUrl } from "@/lib/site";

// Manchester Mark Two is a public, CC BY-SA 4.0 archive whose purpose is to be read,
// cited and linked — including by AI answer engines. We therefore EXPLICITLY welcome the
// documented AI crawlers, not just rely on the "*" wildcard, so the intent is unambiguous
// and survives any future tightening of the default rule.
//
// Tokens and their purpose (verified at each vendor's own docs, 2026-11-30):
//   OpenAI    — OAI-SearchBot (ChatGPT search answers), GPTBot (model training),
//               ChatGPT-User (user-triggered fetches).
//   Anthropic — Claude-SearchBot (search), ClaudeBot (training), Claude-User (user-initiated).
//   Google    — Googlebot already governs Search AND Google's AI answers (AI Overviews / AI
//               Mode use the normal Search index). Google-Extended only governs Gemini
//               *training* and does NOT affect Search, so we allow it for reach.
//   Perplexity— PerplexityBot (search index).
// Only /api/ is withheld from every agent; everything else is open.
const AI_SEARCH_AGENTS = [
  "OAI-SearchBot",
  "GPTBot",
  "ChatGPT-User",
  "Claude-SearchBot",
  "ClaudeBot",
  "Claude-User",
  "Google-Extended",
  "PerplexityBot",
];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: "*", allow: "/", disallow: "/api/" },
      { userAgent: AI_SEARCH_AGENTS, allow: "/", disallow: "/api/" },
    ],
    sitemap: publicUrl("/sitemap.xml"),
    host: publicUrl("/"),
  };
}
