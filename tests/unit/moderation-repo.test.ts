import { describe, expect, it } from "vitest";
import { moderationLedgerSql, transitionFor } from "@/lib/db/moderation-repo";

const reviewer = { actor: "mani:moderator:one", reason: "Source and claim checked" };

describe("moderation transitions", () => {
  it("approves pending content and emits a publish event", () => {
    expect(transitionFor({ status: "pending", appealUsedAt: null }, { ...reviewer, action: "approve" })).toEqual({
      status: "published", ledgerAction: "published", reason: reviewer.reason, appealUsed: false,
    });
  });

  it("rejects pending content with a reason", () => {
    expect(transitionFor({ status: "pending", appealUsedAt: null }, { ...reviewer, action: "reject" }).status).toBe("rejected");
  });

  it("takes down only published content", () => {
    expect(transitionFor({ status: "published", appealUsedAt: null }, { ...reviewer, action: "takedown" }).status).toBe("removed");
    expect(() => transitionFor({ status: "pending", appealUsedAt: null }, { ...reviewer, action: "takedown" })).toThrow(/published/);
  });

  it("allows exactly one appeal and records its decision in the ledger reason", () => {
    const transition = transitionFor(
      { status: "rejected", appealUsedAt: null },
      { ...reviewer, action: "appeal", decision: "approve" },
    );
    expect(transition).toMatchObject({ status: "published", ledgerAction: "appealed", appealUsed: true });
    expect(JSON.parse(transition.reason)).toEqual({ decision: "approve", reason: reviewer.reason });
    expect(() => transitionFor({ status: "rejected", appealUsedAt: "2026-11-26T00:00:00Z" }, { ...reviewer, action: "appeal", decision: "reject" })).toThrow(/one appeal/);
  });

  it("uses an insert-only ledger statement and binds actor/reason as values", () => {
    const sql = moderationLedgerSql(42, { status: "published", ledgerAction: "published", reason: "checked", appealUsed: false }, reviewer.actor);
    expect(sql.text).toMatch(/^insert into decision_ledger/i);
    expect(sql.text).not.toMatch(/update|delete|drop/i);
    expect(sql.values).toEqual([42, "published", "checked", reviewer.actor]);
  });
});
