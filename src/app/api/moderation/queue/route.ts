import { listModerationQueue } from "@/lib/db/moderation-repo";
import { checkModerationAuth } from "@/lib/http/moderation-auth";
import { json, requestIdOf } from "@/lib/http/respond";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const requestId = requestIdOf(request);
  const auth = checkModerationAuth(request);
  if (!auth.ok) return json({ error: auth.status === 503 ? "unavailable" : "unauthorized", requestId }, auth.status, requestId);
  try {
    const items = await listModerationQueue();
    return json({ items, requestId }, 200, requestId);
  } catch {
    return json({ error: "unavailable", requestId }, 503, requestId);
  }
}
