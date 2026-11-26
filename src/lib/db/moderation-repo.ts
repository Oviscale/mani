import type { PoolClient } from "@neondatabase/serverless";
import { DbUnavailableError, directPool, query } from "@/lib/db/client";

export type ModerationAction = "approve" | "reject" | "takedown" | "appeal";
export type AppealDecision = "approve" | "reject";

export type ModerationItem = {
  id: number;
  slug: string;
  label: string;
  category: string;
  type: string;
  source: string | null;
  contributorId: string | null;
  contributorName: string | null;
  status: "published" | "pending" | "rejected" | "removed";
  injectionFlagged: boolean;
  moderationReason: string | null;
  moderationActor: string | null;
  moderatedAt: string | null;
  appealUsedAt: string | null;
  recordedAt: string;
};

export type ModerationCommand = {
  action: ModerationAction;
  actor: string;
  reason: string;
  decision?: AppealDecision;
};

export type Transition = {
  status: ModerationItem["status"];
  ledgerAction: "published" | "rejected" | "removed" | "appealed";
  reason: string;
  appealUsed: boolean;
};

export function transitionFor(item: Pick<ModerationItem, "status" | "appealUsedAt">, command: ModerationCommand): Transition {
  const reason = command.reason.trim();
  if (!reason) throw new Error("moderation reason is required");

  if (command.action === "approve") {
    if (item.status !== "pending") throw new Error("only pending submissions can be approved");
    return { status: "published", ledgerAction: "published", reason, appealUsed: false };
  }
  if (command.action === "reject") {
    if (item.status !== "pending") throw new Error("only pending submissions can be rejected");
    return { status: "rejected", ledgerAction: "rejected", reason, appealUsed: false };
  }
  if (command.action === "takedown") {
    if (item.status !== "published") throw new Error("only published entries can be taken down");
    return { status: "removed", ledgerAction: "removed", reason, appealUsed: false };
  }

  if (item.status !== "rejected") throw new Error("only rejected submissions can be appealed");
  if (item.appealUsedAt) throw new Error("each rejection has one appeal");
  if (!command.decision) throw new Error("appeal decision is required");
  return {
    status: command.decision === "approve" ? "published" : "rejected",
    ledgerAction: "appealed",
    reason: JSON.stringify({ decision: command.decision, reason }),
    appealUsed: true,
  };
}

export function moderationLedgerSql(entityId: number, transition: Transition, actor: string) {
  return {
    text: "insert into decision_ledger (entity_id, action, reason, actor) values ($1, $2, $3, $4)",
    values: [entityId, transition.ledgerAction, transition.reason, actor],
  };
}

const queueSql = `
  select e.id, e.slug, e.label, e.category, e.type, e.source,
         e.contributor_id as "contributorId", c.display_name as "contributorName",
         e.status, e.moderation_reason as "moderationReason",
         e.moderation_actor as "moderationActor", e.moderated_at as "moderatedAt",
         e.appeal_used_at as "appealUsedAt", e.recorded_at as "recordedAt",
         exists (
           select 1 from decision_ledger l
           where l.entity_id = e.id and l.action = 'submitted'
             and l.reason like '%"injectionFlagged":true%'
         ) as "injectionFlagged"
    from entities e
    left join contributors c on c.id = e.contributor_id
   where e.superseded_at is null and e.status = 'pending'
   order by e.recorded_at asc, e.id asc
   limit $1`;

export async function listModerationQueue(limit = 100): Promise<ModerationItem[]> {
  return query<ModerationItem>(queueSql, [Math.min(Math.max(Math.trunc(limit), 1), 500)]);
}

async function applyWithClient(client: PoolClient, entityId: number, command: ModerationCommand) {
  await client.query("begin");
  try {
    const result = await client.query(
      `select e.id, e.status, e.appeal_used_at as "appealUsedAt"
         from entities e where e.id = $1 and e.superseded_at is null for update`,
      [entityId],
    );
    const item = result.rows[0] as Pick<ModerationItem, "status" | "appealUsedAt"> | undefined;
    if (!item) throw new Error("moderation item not found");
    const transition = transitionFor(item, command);
    await client.query(
      `update entities
          set status = $1, moderation_reason = $2, moderation_actor = $3,
              moderated_at = now(), appeal_used_at = case when $4 then now() else appeal_used_at end
        where id = $5`,
      [transition.status, command.reason, command.actor, transition.appealUsed, entityId],
    );
    const ledger = moderationLedgerSql(entityId, transition, command.actor);
    await client.query(ledger.text, ledger.values);
    await client.query("commit");
    return { id: entityId, status: transition.status, action: transition.ledgerAction };
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    throw error;
  }
}

export async function applyModeration(entityId: number, command: ModerationCommand) {
  if (!Number.isSafeInteger(entityId) || entityId < 1) throw new Error("invalid entity id");
  const pool = directPool();
  try {
    const client = await pool.connect();
    try {
      return await applyWithClient(client, entityId, command);
    } finally {
      client.release();
    }
  } catch (error) {
    if (error instanceof DbUnavailableError) throw error;
    throw error;
  } finally {
    await pool.end().catch(() => undefined);
  }
}
