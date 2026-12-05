import { z } from "zod";
import { applyModeration } from "@/lib/db/moderation-repo";
import { checkModerationAuth } from "@/lib/http/moderation-auth";
import { json, requestIdOf } from "@/lib/http/respond";
import { BODY_LIMITS, BodyTooLargeError, readJsonCapped } from "@/lib/http/body-limit";

const commandSchema = z.object({
  action: z.enum(["approve", "reject", "takedown", "appeal"]),
  reason: z.string().trim().min(1).max(2_000),
  decision: z.enum(["approve", "reject"]).optional(),
}).strict();

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = requestIdOf(request);
  let body: unknown;
  try { body = await readJsonCapped(request, BODY_LIMITS.moderation); }
  catch (e) {
    if (e instanceof BodyTooLargeError) return json({ error: "payload_too_large", requestId }, 413, requestId);
    return json({ error: "bad_request", requestId }, 400, requestId);
  }
  const parsed = commandSchema.safeParse(body);
  if (!parsed.success) return json({ error: "bad_request", requestId }, 400, requestId);
  const command = parsed.data;
  const auth = checkModerationAuth(request, command.action === "appeal");
  if (!auth.ok) return json({ error: auth.status === 503 ? "unavailable" : "unauthorized", requestId }, auth.status, requestId);
  const id = Number((await context.params).id);
  if (!Number.isSafeInteger(id) || id < 1) return json({ error: "bad_request", requestId }, 400, requestId);
  try {
    const result = await applyModeration(id, { ...command, actor: auth.actor });
    return json({ ...result, requestId }, 200, requestId);
  } catch (error) {
    if (error instanceof Error && (error.message.includes("only ") || error.message.includes("each ") || error.message.includes("appeal decision"))) {
      return json({ error: "conflict", requestId }, 409, requestId);
    }
    if (error instanceof Error && error.message === "moderation item not found") return json({ error: "not_found", requestId }, 404, requestId);
    return json({ error: "unavailable", requestId }, 503, requestId);
  }
}
