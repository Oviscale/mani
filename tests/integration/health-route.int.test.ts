import { describe, expect, it } from "vitest";
import { GET } from "@/app/api/health/route";

describe("health route integration contract", () => {
  it("returns a cache-safe service response without exposing runtime configuration", async () => {
    const response = await GET(new Request("http://localhost/api/health", { headers: { "x-request-id": "integration-health-1" } }));
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toMatch(/no-store/);
    expect(body).toMatchObject({ status: "ok", service: "mani", requestId: "integration-health-1" });
    expect(JSON.stringify(body)).not.toMatch(/postgres(ql)?:\/\//i);
  });
});
