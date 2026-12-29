import { json, requestIdOf } from "@/lib/http/respond";
import { agentWriteEnabled } from "@/lib/agent/config";

export const dynamic = "force-dynamic";

// Service-level health. Deliberately independent of the database so the first
// deploy is green before the DB is wired; the database check is added in Stage 1.
export async function GET(request: Request) {
  const requestId = requestIdOf(request);
  return json(
    {
      status: "ok",
      service: "mani",
      database: process.env.DATABASE_URL ? "configured" : "not_configured",
      // The commit this build was made from, so a check running against the
      // deployed site can tell WHICH build it is measuring. Without it the CI
      // sweep swept whichever deployment happened to be live and once failed
      // reporting a defect the commit under test had already fixed.
      commit: process.env.VERCEL_GIT_COMMIT_SHA ?? "unknown",
      agentWrite: agentWriteEnabled() ? "enabled" : "off",
      time: new Date().toISOString(),
      requestId,
    },
    200,
    requestId,
  );
}
