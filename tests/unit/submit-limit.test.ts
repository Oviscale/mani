import { describe, expect, it } from "vitest";
import { SUBMIT_RATE, submitRateDecision, createSubmitLimiter } from "@/lib/http/submit-limit";

const T0 = 1_000_000;

describe("submitRateDecision", () => {
  it("allows submissions up to the configured limit within the window", () => {
    const limiter = createSubmitLimiter();
    const results = Array.from({ length: SUBMIT_RATE.limit }, () => submitRateDecision(limiter, "203.0.113.5", T0));
    expect(results.every((r) => r.ok)).toBe(true);
  });

  it("rejects the submission one above the limit with 429", () => {
    const limiter = createSubmitLimiter();
    for (let i = 0; i < SUBMIT_RATE.limit; i++) submitRateDecision(limiter, "203.0.113.5", T0);
    const over = submitRateDecision(limiter, "203.0.113.5", T0);
    expect(over).toMatchObject({ ok: false, status: 429 });
  });

  it("sets a Retry-After header with whole seconds until the window reopens", () => {
    const limiter = createSubmitLimiter();
    for (let i = 0; i < SUBMIT_RATE.limit; i++) submitRateDecision(limiter, "203.0.113.5", T0);
    const over = submitRateDecision(limiter, "203.0.113.5", T0 + 1_000);
    expect(over.ok).toBe(false);
    if (over.ok) return;
    expect(over.headers["retry-after"]).toBe(String(Math.ceil((SUBMIT_RATE.windowMs - 1_000) / 1000)));
  });

  it("allows again once the window has passed", () => {
    const limiter = createSubmitLimiter();
    for (let i = 0; i < SUBMIT_RATE.limit; i++) submitRateDecision(limiter, "203.0.113.5", T0);
    expect(submitRateDecision(limiter, "203.0.113.5", T0 + SUBMIT_RATE.windowMs).ok).toBe(true);
  });

  it("limits each client IP independently", () => {
    const limiter = createSubmitLimiter();
    for (let i = 0; i < SUBMIT_RATE.limit; i++) submitRateDecision(limiter, "203.0.113.5", T0);
    expect(submitRateDecision(limiter, "198.51.100.7", T0).ok).toBe(true);
  });
});
