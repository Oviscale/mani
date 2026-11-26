import { beforeEach, describe, expect, it, vi } from "vitest";

const { listQueueMock, applyMock } = vi.hoisted(() => ({ listQueueMock: vi.fn(), applyMock: vi.fn() }));
vi.mock("@/lib/db/moderation-repo", () => ({ listModerationQueue: listQueueMock, applyModeration: applyMock }));

import { GET } from "@/app/api/moderation/queue/route";
import { POST } from "@/app/api/moderation/[id]/route";

const headers = { authorization: "Bearer review", "x-request-id": "mod-test-1", "content-type": "application/json" };
const request = (url: string, init?: RequestInit) => new Request(`http://localhost${url}`, { ...init, headers: { ...headers, ...(init?.headers ?? {}) } });

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("MODERATION_REVIEWER_TOKEN", "review");
  vi.stubEnv("MODERATION_REVIEWER_ACTOR", "mani:moderator:one");
  vi.stubEnv("MODERATION_APPEAL_TOKEN", "appeal");
  vi.stubEnv("MODERATION_APPEAL_ACTOR", "mani:moderator:two");
  listQueueMock.mockResolvedValue([{ id: 7, status: "pending" }]);
  applyMock.mockResolvedValue({ id: 7, status: "published", action: "published" });
});

describe("moderation routes", () => {
  it("requires reviewer auth for the queue", async () => {
    const res = await GET(request("/api/moderation/queue", { headers: { authorization: "Bearer wrong" } }));
    expect(res.status).toBe(401);
    expect(listQueueMock).not.toHaveBeenCalled();
  });

  it("returns the pending queue only after reviewer auth", async () => {
    const res = await GET(request("/api/moderation/queue"));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ items: [{ id: 7, status: "pending" }] });
  });

  it("derives the actor from the authenticated server configuration", async () => {
    const res = await POST(request("/api/moderation/7", {
      method: "POST",
      body: JSON.stringify({ action: "approve", reason: "checked" }),
    }), { params: Promise.resolve({ id: "7" }) });
    expect(res.status).toBe(200);
    expect(applyMock).toHaveBeenCalledWith(7, { action: "approve", reason: "checked", actor: "mani:moderator:one" });
  });

  it("rejects a client-supplied actor field rather than accepting impersonation", async () => {
    const res = await POST(request("/api/moderation/7", {
      method: "POST",
      body: JSON.stringify({ action: "approve", reason: "checked", actor: "mani:moderator:attacker" }),
    }), { params: Promise.resolve({ id: "7" }) });
    expect(res.status).toBe(400);
    expect(applyMock).not.toHaveBeenCalled();
  });

  it("requires the separate appeal credential for appeal actions", async () => {
    const res = await POST(request("/api/moderation/7", {
      method: "POST",
      body: JSON.stringify({ action: "appeal", decision: "approve", reason: "New evidence" }),
    }), { params: Promise.resolve({ id: "7" }) });
    expect(res.status).toBe(401);
    expect(applyMock).not.toHaveBeenCalled();
  });
});
