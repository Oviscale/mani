import { checkBearer } from "@/lib/http/auth";

export type ModerationAuth = { ok: true; actor: string } | { ok: false; status: 401 | 503 };

export function checkModerationAuth(request: Request, appeal = false): ModerationAuth {
  const token = appeal ? process.env.MODERATION_APPEAL_TOKEN : process.env.MODERATION_REVIEWER_TOKEN;
  const actor = appeal ? process.env.MODERATION_APPEAL_ACTOR : process.env.MODERATION_REVIEWER_ACTOR;
  const checked = checkBearer(request.headers.get("authorization"), token);
  if (!checked.ok) return checked;
  if (!actor) return { ok: false, status: 503 };
  return { ok: true, actor };
}
