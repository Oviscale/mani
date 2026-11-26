import { graphQuerySchema } from "@/lib/http/validation";
import { fetchGraph } from "@/lib/db/graph-repo";
import { json, requestIdOf } from "@/lib/http/respond";
import { log } from "@/lib/log";

export const dynamic = "force-dynamic";

/** Public read endpoint: the clustered, typed graph for the Node Ascent front end. */
export async function GET(request: Request) {
  const requestId = requestIdOf(request);
  const params = Object.fromEntries(new URL(request.url).searchParams);
  const parsed = graphQuerySchema.safeParse(params);
  if (!parsed.success) {
    return json({ error: "bad_request", requestId }, 400, requestId);
  }
  try {
    const graph = await fetchGraph(parsed.data.limit ?? 5000, parsed.data.q);
    return json({ ...graph, requestId }, 200, requestId);
  } catch (e) {
    log("error", "graph fetch failed", { requestId, error: e instanceof Error ? e.message : String(e) });
    return json({ error: "unavailable", requestId }, 503, requestId);
  }
}
