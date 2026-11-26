/**
 * The agent write lane is deliberately disabled unless the owner explicitly
 * enables it in the runtime environment. No agent write route exists in this
 * release; this flag is exposed in health so operators can verify the state.
 */
export function agentWriteEnabled(env: { AGENT_WRITE_ENABLED?: string } = {
  AGENT_WRITE_ENABLED: process.env.AGENT_WRITE_ENABLED,
}): boolean {
  return env.AGENT_WRITE_ENABLED?.trim().toLowerCase() === "true";
}
