import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { GET } from "@/app/api/health/route";

describe("GET /api/health", () => {
  it("returns 200 with an ok status and the service name", async () => {
    const res = await GET(new Request("http://localhost/api/health"));
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body.status).toBe("ok");
    expect(body.service).toBe("mani");
    expect(body).toHaveProperty("requestId");
    expect(body).toHaveProperty("time");
  });

  it("reports the database as configured or not_configured (never leaks the URL)", async () => {
    const res = await GET(new Request("http://localhost/api/health"));
    const body = (await res.json()) as Record<string, unknown>;
    expect(["configured", "not_configured"]).toContain(body.database);
    expect(body.agentWrite).toBe("off");
    expect(JSON.stringify(body)).not.toMatch(/postgres(ql)?:\/\//);
  });

  it("sends no-store cache headers", async () => {
    const res = await GET(new Request("http://localhost/api/health"));
    expect(res.headers.get("cache-control") ?? "").toMatch(/no-store/);
  });
});

describe("the health route names the commit it was built from", () => {
  // The CI sweep runs against the deployed site, and on cc02c3f it measured
  // two builds at once: the alias moved to that commit at 18:07:06.347 while
  // the sweep was running, so the earlier cases read the previous build and
  // the job failed reporting a defect its own commit had already fixed. A
  // check that cannot tell which build it measured is not a gate. The route
  // now carries the build's commit SHA so CI can wait for, and then confirm,
  // the deployment that matches the commit under test.
  const source = readFileSync("src/app/api/health/route.ts", "utf8");

  it("reads the commit SHA Vercel injects at build time", () => {
    expect(source).toContain("VERCEL_GIT_COMMIT_SHA");
  });

  it("reports it under a stable key", () => {
    expect(source).toMatch(/commit:/);
  });

  it("CONTROL says unknown rather than inventing one when the variable is absent", () => {
    // A health route that omits the key, or prints an empty string, would let CI
    // match nothing and wait forever, or match everything and wait for nothing.
    expect(source).toMatch(/"unknown"|'unknown'/);
  });

  it("CONTROL stays dynamic, so the value is not frozen into a static page", () => {
    expect(source).toContain('export const dynamic = "force-dynamic"');
  });
});

describe("the health route's commit, as the route actually answers it", () => {
  // Every rule above reads the source. An adversarial review showed what that
  // misses: a route that returns a hardcoded "unknown" with the env var's name
  // left in a comment, one that reads VERCEL_GIT_COMMIT_REF instead, and one
  // that moves the value into a nested object all passed those rules. These
  // call GET and read the answer.
  const saved = process.env.VERCEL_GIT_COMMIT_SHA;
  afterEach(() => {
    if (saved === undefined) delete process.env.VERCEL_GIT_COMMIT_SHA;
    else process.env.VERCEL_GIT_COMMIT_SHA = saved;
  });

  it("returns the SHA the build was made from, at the top level", async () => {
    process.env.VERCEL_GIT_COMMIT_SHA = "1fc3172220e10f587d4aedbf3b1b67cb21460f9b";
    const res = await GET(new Request("http://localhost/api/health"));
    const body = (await res.json()) as Record<string, unknown>;
    expect(body.commit).toBe("1fc3172220e10f587d4aedbf3b1b67cb21460f9b");
  });

  it("CONTROL answers \"unknown\", not an empty string, when the build did not say", async () => {
    delete process.env.VERCEL_GIT_COMMIT_SHA;
    const res = await GET(new Request("http://localhost/api/health"));
    const body = (await res.json()) as Record<string, unknown>;
    expect(body.commit).toBe("unknown");
  });

  it("CONTROL the value the CI poll reads is the one GET returned", async () => {
    // The poll extracts it with sed from the raw body. A nested
    // build: { commit } would still match that pattern while meaning something
    // else, so this pins the shape the poll is written against.
    process.env.VERCEL_GIT_COMMIT_SHA = "abc1234";
    const res = await GET(new Request("http://localhost/api/health"));
    const raw = await res.text();
    expect(/"commit":"([^"]*)"/.exec(raw)?.[1]).toBe("abc1234");
  });
});
