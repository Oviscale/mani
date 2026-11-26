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
