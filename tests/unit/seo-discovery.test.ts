import { beforeEach, describe, expect, it, vi } from "vitest";

const { fetchPublishedSlugsMock } = vi.hoisted(() => ({ fetchPublishedSlugsMock: vi.fn() }));
vi.mock("@/lib/db/content-repo", () => ({ fetchPublishedSlugs: fetchPublishedSlugsMock }));

import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import { GET as llmsGet } from "@/app/llms.txt/route";

beforeEach(() => {
  fetchPublishedSlugsMock.mockReset();
});

describe("discovery endpoints", () => {
  it("points crawlers at the public sitemap and excludes APIs", () => {
    const r = robots();
    expect(r.sitemap).toBe("https://mani.manchesteraiguild.com/sitemap.xml");
    const rules = Array.isArray(r.rules) ? r.rules : [r.rules];
    // Every rule opens the site and withholds only /api/.
    for (const rule of rules) {
      expect(rule.allow).toBe("/");
      expect(rule.disallow).toBe("/api/");
    }
    // The wildcard default is present.
    expect(rules.some((rule) => rule.userAgent === "*")).toBe(true);
    // The documented AI-search crawlers are explicitly welcomed.
    const named = rules.flatMap((rule) => (Array.isArray(rule.userAgent) ? rule.userAgent : [rule.userAgent]));
    for (const agent of ["OAI-SearchBot", "Claude-SearchBot", "GPTBot", "ClaudeBot", "Google-Extended", "PerplexityBot"]) {
      expect(named).toContain(agent);
    }
  });

  it("renders llms.txt as public plain text with stable links", async () => {
    const response = llmsGet();
    expect(response.headers.get("content-type")).toContain("text/plain");
    const body = await response.text();
    expect(body).toContain("# Manchester Mark Two");
    expect(body).toContain("https://mani.manchesteraiguild.com/api/graph");
    expect(body).not.toContain("DATABASE_URL");
    const windowsUserPath = ["C:", "Users", ""].join("\\");
    expect(body).not.toContain(windowsUserPath);
  });

  it("sitemaps only the home, llms surface, and current published slugs", async () => {
    fetchPublishedSlugsMock.mockResolvedValue([
      { slug: "alan-turing", recorded_at: "2026-11-06T00:00:00Z" },
      { slug: "the-hacienda", recorded_at: "2026-11-07T00:00:00Z" },
    ]);
    const result = await sitemap();
    expect(result.map((entry) => entry.url)).toEqual([
      "https://mani.manchesteraiguild.com/",
      "https://mani.manchesteraiguild.com/llms.txt",
      "https://mani.manchesteraiguild.com/node/alan-turing",
      "https://mani.manchesteraiguild.com/node/the-hacienda",
    ]);
    expect(fetchPublishedSlugsMock).toHaveBeenCalledOnce();
  });
});
