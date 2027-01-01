// Phase 2.4 of MANI-PAUSE-AND-RESET: an unparseable judge answer must be asked
// again, not recorded as a refusal.
//
// Before prune-judged.mjs existed, an unanswered item cost the entry its verdict
// and nothing else. Now a refusal DELETES the sentence, so "the judge did not
// answer for this item" would silently delete correct, well-cited prose on the
// strength of a reply the parser could not read. The known cause of that is not
// hypothetical: on 30 December 2026 a regex that ate the newline turned 45 real
// refusals into 64, 27 of them phantom.
//
// Offline by construction: every reply here is a recorded string. The ask
// function is supplied by the test, so nothing calls a model.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { judgeBatch, verdictsFor, parseAnswer } from "../../../scripts/hydrate/judge-parse.mjs";

const item = (n: number) => ({ sentence: `Sentence ${n}.`, markers: [n], source: "a page" });
const BATCH = [item(1), item(2), item(3)];
const missingCount = (v: Array<{ unanswered?: boolean }>) => v.filter((x) => x.unanswered).length;

describe("parseAnswer reads the judge's reply", () => {
  it("keeps a NO that follows a YES", () => {
    const m = parseAnswer("1: YES\n2: NO - not mentioned\n3: YES");
    expect([...m.keys()].sort()).toEqual([1, 2, 3]);
    expect(m.get(2)!.ok).toBe(false);
    expect(m.get(2)!.why).toBe("not mentioned");
  });

  it("does not let a reason swallow the next line", () => {
    // [\s-]* ate the newline and (.*)$ then consumed the whole next line.
    const m = parseAnswer("1: YES\n2: NO - the source does not say this");
    expect(m.get(1)!.why).toBe("");
    expect(m.get(2)!.ok).toBe(false);
  });

  it("returns nothing for a reply it cannot read", () => {
    expect(parseAnswer("I am unable to assess these claims.").size).toBe(0);
  });
});

describe("verdictsFor names the items with no answer", () => {
  it("reports the gap rather than filling it", () => {
    const { verdicts, missing } = verdictsFor("1: YES\n3: NO - not on the page", BATCH);
    expect(missing).toEqual([2]);
    expect(verdicts).toHaveLength(3);
  });

  it("an unanswered item is not marked as a refusal with an invented reason", () => {
    const { verdicts } = verdictsFor("1: YES\n3: NO - not on the page", BATCH);
    expect(verdicts[1]!.unanswered).toBe(true);
  });

  it("an answered refusal is not marked unanswered", () => {
    const { verdicts } = verdictsFor("1: YES\n2: NO - not on the page\n3: YES", BATCH);
    expect(verdicts[1]!.ok).toBe(false);
    expect(verdicts[1]!.unanswered).toBeFalsy();
    expect(missingCount(verdicts)).toBe(0);
  });
});

describe("judgeBatch asks again for the items the judge did not answer", () => {
  it("re-asks, and only for the missing item", async () => {
    const asked: Array<Array<{ sentence: string }>> = [];
    const replies = ["1: YES\n3: NO - not on the page", "1: NO - the source does not mention it"];
    const { verdicts, attempts } = await judgeBatch(BATCH, async (items) => {
      asked.push(items);
      return { text: replies[asked.length - 1]!, provider: "gemini" };
    });
    expect(attempts).toBe(2);
    expect(asked[1]).toHaveLength(1);
    expect(asked[1]![0]!.sentence).toBe("Sentence 2.");
    expect(missingCount(verdicts)).toBe(0);
    expect(verdicts[1]!.ok).toBe(false);
    expect(verdicts[1]!.why).toBe("the source does not mention it");
  });

  it("CONTROL: a reply that answers everything is not asked again", async () => {
    let calls = 0;
    const { attempts } = await judgeBatch(BATCH, async () => {
      calls += 1;
      return { text: "1: YES\n2: YES\n3: NO - not on the page", provider: "gemini" };
    });
    expect(calls).toBe(1);
    expect(attempts).toBe(1);
  });

  it("gives up after a bounded number of attempts and says so", async () => {
    let calls = 0;
    const { verdicts, attempts } = await judgeBatch(BATCH, async () => {
      calls += 1;
      return { text: "I am unable to assess these claims.", provider: "gemini" };
    });
    expect(attempts).toBe(3);
    expect(calls).toBe(3);
    expect(missingCount(verdicts)).toBe(3);
    for (const v of verdicts) expect(v.ok).toBe(false);
  });

  it("an unanswered item keeps a reason that says it was not answered", async () => {
    const { verdicts } = await judgeBatch(BATCH, async () => ({ text: "nothing parseable", provider: "gemini" }));
    for (const v of verdicts) expect(String(v.why)).toContain("did not answer");
  });

  it("with no attempts allowed, every item comes back unanswered and refused", async () => {
    // This is the path that fills a verdict the loop never reached. Without this
    // row the fallback is dead code: a mutation round found that seeding the
    // array with a refusal, or approving the unfilled items, changed nothing,
    // because every slot is assigned on the first attempt when attempts are
    // allowed at all.
    let calls = 0;
    const { verdicts, attempts, overall } = await judgeBatch(BATCH, async () => {
      calls += 1;
      return { text: "1: YES\n2: YES\n3: YES", provider: "gemini" };
    }, { attemptsAllowed: 0 });
    expect(calls).toBe(0);
    expect(attempts).toBe(0);
    expect(overall).toBe("incomplete");
    expect(missingCount(verdicts)).toBe(3);
    for (const v of verdicts) {
      expect(v.ok).toBe(false);
      expect(v.unanswered).toBe(true);
      expect(String(v.why)).toContain("did not answer");
      expect(v.sentence).toBeTruthy();
    }
  });

  it("the verdict of an entry with an unanswered item is not a judgement", async () => {
    const { overall } = await judgeBatch(BATCH, async () => ({ text: "nothing parseable", provider: "gemini" }));
    expect(overall).toBe("incomplete");
  });

  it("CONTROL: an entry whose items are all answered gets pass or fail", async () => {
    const pass = await judgeBatch(BATCH, async () => ({ text: "1: YES\n2: YES\n3: YES", provider: "gemini" }));
    expect(pass.overall).toBe("pass");
    const fail = await judgeBatch(BATCH, async () => ({ text: "1: YES\n2: NO - no\n3: YES", provider: "gemini" }));
    expect(fail.overall).toBe("fail");
  });
});

describe("the parser lives in one place", () => {
  it("judge-prose.mjs imports it rather than holding its own copy", () => {
    const src = readFileSync(path.join(process.cwd(), "scripts", "hydrate", "judge-prose.mjs"), "utf8");
    expect(src).toContain("judge-parse.mjs");
    // A second copy of the pattern is a second thing to fix.
    expect(src).not.toContain("(YES|NO)");
  });

  it("the .mjs control reads it by import, not by eval of another file's source", () => {
    const src = readFileSync(path.join(process.cwd(), "scripts", "hydrate", "control-judge-parse.mjs"), "utf8");
    expect(src).toContain("judge-parse.mjs");
    expect(src).not.toContain("eval(");
  });
});
