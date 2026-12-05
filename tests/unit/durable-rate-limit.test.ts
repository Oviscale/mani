import { describe, expect, it } from "vitest";
import { durableSubmitDecision, type SubmitStore } from "@/lib/http/durable-rate-limit";

const CFG = { limit: 5, windowMs: 600_000 };
const now = 1_000_000_000_000;
const windowStartMs = Math.floor(now / CFG.windowMs) * CFG.windowMs;

function storeReturning(counts: number[]): SubmitStore {
  let i = 0;
  return { hit: async () => ({ count: counts[Math.min(i++, counts.length - 1)]!, windowStartMs }) };
}

describe("durableSubmitDecision", () => {
  it("allows up to the limit and denies beyond it, counting the global DB value", async () => {
    const store = storeReturning([1, 2, 3, 4, 5, 6]);
    const results = [];
    for (let n = 0; n < 6; n++) results.push(await durableSubmitDecision(store, "1.2.3.4", CFG, now));
    expect(results.slice(0, 5).every((r) => r.allowed)).toBe(true);
    expect(results[5]!.allowed).toBe(false);
    expect(results[5]!.degraded).toBe(false);
    expect(results[5]!.retryAfterSec).toBeGreaterThan(0);
  });

  it("fails CLOSED (degraded) when the store throws, so a DB fault cannot bypass the cap", async () => {
    const store: SubmitStore = { hit: async () => { throw new Error("db down"); } };
    const r = await durableSubmitDecision(store, "1.2.3.4", CFG, now);
    expect(r.allowed).toBe(false);
    expect(r.degraded).toBe(true);
    expect(r.retryAfterSec).toBeGreaterThan(0);
  });

  it("fails CLOSED (degraded) when the store hangs past the timeout, not open — a flood that induces contention is denied", async () => {
    const store: SubmitStore = { hit: () => new Promise(() => {}) }; // never resolves
    const r = await durableSubmitDecision(store, "1.2.3.4", CFG, now, 20);
    expect(r.allowed).toBe(false);
    expect(r.degraded).toBe(true);
  });

  it("computes retry-after from the window end using the DB-aligned window start", async () => {
    const store = storeReturning([6]);
    const r = await durableSubmitDecision(store, "1.2.3.4", CFG, windowStartMs + 60_000);
    // 10-min window, 1 min elapsed → ~9 min (540s) remaining
    expect(r.retryAfterSec).toBe(540);
  });

  it("does not throw for an unknown IP key", async () => {
    const store = storeReturning([1]);
    const r = await durableSubmitDecision(store, "unknown", CFG, now);
    expect(r.allowed).toBe(true);
  });
});
