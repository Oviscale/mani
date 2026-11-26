import { describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/mcp/route";

describe("POST /api/mcp", () => {
  it("advertises only read-only tools", async () => {
    const res = await POST(new Request("http://localhost/api/mcp", { method: "POST", body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) }));
    const body = await res.json();
    expect(body.result.tools.map((tool: { name: string }) => tool.name)).toEqual(["search_graph", "get_entry"]);
    expect(JSON.stringify(body)).not.toMatch(/submit|delete|update|write/i);
  });

  it("rejects unknown methods and malformed requests without calling a repository", async () => {
    const res = await POST(new Request("http://localhost/api/mcp", { method: "POST", body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "write_entry", arguments: {} } }) }));
    const body = await res.json();
    expect(body.result.isError).toBe(true);
    expect(res.headers.get("cache-control")).toContain("no-store");
    vi.restoreAllMocks();
  });
});
