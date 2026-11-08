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

describe("submit rate policy literal", () => {
  it("is five submissions per 600000 ms (ten minutes)", () => {
    expect(SUBMIT_RATE).toEqual({ limit: 5, windowMs: 600_000 });
  });
});

describe("submitRateDecision window boundary", () => {
  it("still rejects one millisecond before the window closes", () => {
    const limiter = createSubmitLimiter();
    for (let i = 0; i < SUBMIT_RATE.limit; i++) submitRateDecision(limiter, "203.0.113.5", T0);
    expect(submitRateDecision(limiter, "203.0.113.5", T0 + SUBMIT_RATE.windowMs - 1).ok).toBe(false);
  });

  it("allows again at exactly windowMs after the first submission", () => {
    const limiter = createSubmitLimiter();
    for (let i = 0; i < SUBMIT_RATE.limit; i++) submitRateDecision(limiter, "203.0.113.5", T0);
    expect(submitRateDecision(limiter, "203.0.113.5", T0 + SUBMIT_RATE.windowMs).ok).toBe(true);
  });
});

describe("submitRateDecision refill after reset", () => {
  it("grants a full new allowance after the window resets, then rejects the next one", () => {
    const limiter = createSubmitLimiter();
    const reset = T0 + SUBMIT_RATE.windowMs;
    for (let i = 0; i < SUBMIT_RATE.limit; i++) submitRateDecision(limiter, "203.0.113.5", T0);
    const refill = Array.from({ length: SUBMIT_RATE.limit }, () =>
      submitRateDecision(limiter, "203.0.113.5", reset),
    );
    expect(refill.every((r) => r.ok)).toBe(true);
    expect(submitRateDecision(limiter, "203.0.113.5", reset).ok).toBe(false);
  });
});
