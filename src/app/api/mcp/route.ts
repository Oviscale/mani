import { z } from "zod";
import { fetchPublishedEntity } from "@/lib/db/content-repo";
import { fetchGraph } from "@/lib/db/graph-repo";
import { json, requestIdOf } from "@/lib/http/respond";
import { BODY_LIMITS, BodyTooLargeError, readJsonCapped } from "@/lib/http/body-limit";

/**
 * Read-only MCP-compatible JSON-RPC surface for Layer 0 and other approved
 * clients. This route intentionally exposes no mutation tool, credentials, or
 * arbitrary SQL/network capability.
 */
export const dynamic = "force-dynamic";

const requestSchema = z.object({
  jsonrpc: z.literal("2.0"),
  id: z.union([z.string(), z.number(), z.null()]),
  method: z.enum(["initialize", "tools/list", "tools/call"]),
  params: z.record(z.string(), z.unknown()).optional(),
}).strict();

const callSchema = z.object({
  name: z.enum(["search_graph", "get_entry"]),
  arguments: z.record(z.string(), z.unknown()).default({}),
}).strict();

const searchArgs = z.object({ q: z.string().trim().min(1).max(100), limit: z.number().int().min(1).max(100).default(20) }).strict();
const entryArgs = z.object({ slug: z.string().trim().min(1).max(200) }).strict();

const tools = [
  { name: "search_graph", description: "Search published Manchester Mark Two graph entries.", inputSchema: { type: "object", required: ["q"], properties: { q: { type: "string", maxLength: 100 }, limit: { type: "integer", minimum: 1, maximum: 100 } }, additionalProperties: false } },
  { name: "get_entry", description: "Read one published entry by its permanent slug.", inputSchema: { type: "object", required: ["slug"], properties: { slug: { type: "string", maxLength: 200 } }, additionalProperties: false } },
];

function result(id: string | number | null, value: unknown, requestId: string) {
  return json({ jsonrpc: "2.0", id, result: value, requestId }, 200, requestId);
}

export async function POST(request: Request) {
  const requestId = requestIdOf(request);
  let parsed: z.infer<typeof requestSchema>;
  try {
    parsed = requestSchema.parse(await readJsonCapped(request, BODY_LIMITS.mcp));
  } catch (e) {
    if (e instanceof BodyTooLargeError) return json({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Request too large" }, requestId }, 413, requestId);
    return json({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Invalid request" }, requestId }, 400, requestId);
  }

  if (parsed.method === "initialize") {
    return result(parsed.id, { protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "mani-read-lane", version: "1" } }, requestId);
  }
  if (parsed.method === "tools/list") return result(parsed.id, { tools }, requestId);

  const call = callSchema.safeParse(parsed.params);
  if (!call.success) return result(parsed.id, { isError: true, content: [{ type: "text", text: "Invalid tool call" }] }, requestId);

  try {
    if (call.data.name === "search_graph") {
      const args = searchArgs.parse(call.data.arguments);
      const graph = await fetchGraph(args.limit, args.q);
      return result(parsed.id, { content: [{ type: "text", text: JSON.stringify(graph) }] }, requestId);
    }
    const args = entryArgs.parse(call.data.arguments);
    const entry = await fetchPublishedEntity(args.slug);
    return result(parsed.id, { content: [{ type: "text", text: JSON.stringify(entry) }] }, requestId);
  } catch {
    return result(parsed.id, { isError: true, content: [{ type: "text", text: "Invalid arguments or unavailable" }] }, requestId);
  }
}
