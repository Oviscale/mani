import { describe, expect, it } from "vitest";
import { agentWriteEnabled } from "@/lib/agent/config";

describe("agent write lane configuration", () => {
  it("is off unless the exact true value is explicitly configured", () => {
    expect(agentWriteEnabled({})).toBe(false);
    expect(agentWriteEnabled({ AGENT_WRITE_ENABLED: "false" })).toBe(false);
    expect(agentWriteEnabled({ AGENT_WRITE_ENABLED: "1" })).toBe(false);
    expect(agentWriteEnabled({ AGENT_WRITE_ENABLED: " true " })).toBe(true);
  });
});
