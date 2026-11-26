import { describe, expect, it, vi } from "vitest";

import { checkModerationAuth } from "@/lib/http/moderation-auth";

function request(token?: string) {
  return new Request("http://localhost/api/moderation/queue", token ? { headers: { authorization: `Bearer ${token}` } } : undefined);
}

describe("moderation authentication", () => {
  it("fails closed when the reviewer secret or actor is missing", () => {
    vi.stubEnv("MODERATION_REVIEWER_TOKEN", "");
    vi.stubEnv("MODERATION_REVIEWER_ACTOR", "mani:moderator:one");
    expect(checkModerationAuth(request("secret"))).toEqual({ ok: false, status: 503 });
    vi.stubEnv("MODERATION_REVIEWER_TOKEN", "secret");
    vi.stubEnv("MODERATION_REVIEWER_ACTOR", "");
    expect(checkModerationAuth(request("secret"))).toEqual({ ok: false, status: 503 });
  });

  it("accepts only the configured bearer token and returns the server-side actor", () => {
    vi.stubEnv("MODERATION_REVIEWER_TOKEN", "secret");
    vi.stubEnv("MODERATION_REVIEWER_ACTOR", "mani:moderator:one");
    expect(checkModerationAuth(request("wrong"))).toEqual({ ok: false, status: 401 });
    expect(checkModerationAuth(request("secret"))).toEqual({ ok: true, actor: "mani:moderator:one" });
  });

  it("uses a separate appeal credential and actor", () => {
    vi.stubEnv("MODERATION_REVIEWER_TOKEN", "review");
    vi.stubEnv("MODERATION_REVIEWER_ACTOR", "mani:moderator:one");
    vi.stubEnv("MODERATION_APPEAL_TOKEN", "appeal");
    vi.stubEnv("MODERATION_APPEAL_ACTOR", "mani:moderator:two");
    expect(checkModerationAuth(request("review"), true)).toEqual({ ok: false, status: 401 });
    expect(checkModerationAuth(request("appeal"), true)).toEqual({ ok: true, actor: "mani:moderator:two" });
  });
});
