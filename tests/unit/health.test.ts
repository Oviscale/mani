import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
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
  // The CI sweep runs against the deployed site, and on cc02c3f it swept the
  // PREVIOUS deployment: the new one was created at 18:05:54 and the sweep
  // started around 18:07, so the job failed reporting a defect its own commit had
  // already fixed. A check that cannot tell which build it measured is not a
  // gate. The route now carries the build's commit SHA so CI can wait for the
  // deployment that matches the commit under test.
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
