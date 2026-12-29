import { beforeEach, describe, expect, it, vi } from "vitest";

const { fetchPublishedSlugsMock } = vi.hoisted(() => ({ fetchPublishedSlugsMock: vi.fn() }));
vi.mock("@/lib/db/content-repo", () => ({ fetchPublishedSlugs: fetchPublishedSlugsMock }));

import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import { GET as llmsGet } from "@/app/llms.txt/route";
import { CATEGORIES } from "@/lib/http/validation";
import { categorySlug } from "@/lib/content/routes";

type Rule = { userAgent?: string | string[]; allow?: string | string[]; disallow?: string | string[] };

beforeEach(() => {
  fetchPublishedSlugsMock.mockReset();
});

describe("discovery endpoints", () => {
  it("points crawlers at the public sitemap and excludes APIs", () => {
    const r = robots();
    expect(r.sitemap).toBe("https://mani.oviscale.com/sitemap.xml");
    const rules = Array.isArray(r.rules) ? r.rules : [r.rules];
    // Every rule opens the site and withholds the API surface by default.
    for (const rule of rules) {
      const allow = Array.isArray(rule.allow) ? rule.allow : [rule.allow];
      expect(allow).toContain("/");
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
    expect(body).toContain("https://mani.oviscale.com/api/graph");
    expect(body).not.toContain("DATABASE_URL");
    const windowsUserPath = ["C:", "Users", ""].join("\\");
    expect(body).not.toContain(windowsUserPath);
  });

  it("sitemaps the home, llms surface, browse routes, every category, and current published slugs", async () => {
    fetchPublishedSlugsMock.mockResolvedValue([
      { slug: "alan-turing", recorded_at: "2026-11-06T00:00:00Z" },
      { slug: "the-hacienda", recorded_at: "2026-11-07T00:00:00Z" },
    ]);
    const result = await sitemap();
    const urls = result.map((entry) => entry.url);
    expect(urls.slice(0, 4)).toEqual([
      "https://mani.oviscale.com/",
      "https://mani.oviscale.com/llms.txt",
      "https://mani.oviscale.com/explore",
      "https://mani.oviscale.com/contribute",
    ]);
    expect(urls).toContain("https://mani.oviscale.com/node/alan-turing");
    expect(urls).toContain("https://mani.oviscale.com/node/the-hacienda");
    expect(fetchPublishedSlugsMock).toHaveBeenCalledOnce();
  });

  it("sitemaps every category page, so a browse route is not invisible to a crawler", async () => {
    // /explore, /contribute and all 22 category pages were absent. A URL that
    // is not in the sitemap and not linked from the homepage is one a crawler
    // may never reach.
    fetchPublishedSlugsMock.mockResolvedValue([]);
    const urls = (await sitemap()).map((entry) => entry.url);
    for (const category of CATEGORIES) {
      expect(urls, `category ${category} is missing from the sitemap`).toContain(
        `https://mani.oviscale.com/category/${categorySlug(category)}`,
      );
    }
    expect(urls.length).toBeGreaterThanOrEqual(CATEGORIES.length + 4);
  });

  it("does not disallow a path that llms.txt tells an agent to read", async () => {
    // robots.txt withheld /api/ from every agent while llms.txt advertised
    // /api/graph as the read-only graph. A compliant AI crawler obeyed robots
    // and never fetched the API the site invited it to read. Derived from the
    // llms body, not a hand-written list, so a new link is covered too.
    const body = await (await llmsGet()).text();
    const paths = [...body.matchAll(/https:\/\/mani\.oviscale\.com(\/[^)\s]*)/g)].map((m) => m[1] ?? "").filter((p) => p !== "");
    expect(paths.length).toBeGreaterThan(2);
    const rules = Array.isArray(robots().rules) ? robots().rules as Rule[] : [robots().rules as Rule];
    for (const path of paths) {
      for (const rule of rules) {
        const disallow = Array.isArray(rule.disallow) ? rule.disallow : [rule.disallow];
        const allow = Array.isArray(rule.allow) ? rule.allow : [rule.allow];
        const blocked = disallow.some((d) => typeof d === "string" && d !== "" && path.startsWith(d));
        // An empty Allow entry must not count: "".startsWith() is true for every
        // path, so emptying the /api/graph string left this check passing while
        // robots.txt no longer allowed anything. Found by mutation.
        const excepted = allow.some((a) => typeof a === "string" && a !== "" && a !== "/" && path.startsWith(a));
        expect(blocked && !excepted, `llms.txt advertises ${path} but robots.txt blocks it`).toBe(false);
      }
    }
  });

  it("names the advertised API path in Allow, not merely something that matches it", () => {
    const rules = Array.isArray(robots().rules) ? robots().rules as Rule[] : [robots().rules as Rule];
    for (const rule of rules) {
      const allow = Array.isArray(rule.allow) ? rule.allow : [rule.allow];
      expect(allow).toContain("/api/graph");
      expect(allow.filter((a) => a === "" || a === undefined)).toEqual([]);
    }
  });

  it("CONTROL still withholds the rest of the API surface", () => {
    const rules = Array.isArray(robots().rules) ? robots().rules as Rule[] : [robots().rules as Rule];
    for (const rule of rules) {
      expect(rule.disallow).toBe("/api/");
    }
  });
});
