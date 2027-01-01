// Five football nodes were refused by the subject gate although their resolved
// article is the right one. Measured on 1 January 2027 in the top-up writer run:
// "Manchester City's 2012 title" cites "2011-12 Manchester City F.C. season",
// "Manchester United's 1999 treble" cites "1998-99 Manchester United F.C. season",
// and so on for Oldham 1991, Wigan 2013 and Manchester City 2023. Each was
// reported as "the fetched article is about a different subject" and written off.
//
// An English football honour is dated by the year the season ENDS, which is why
// the node's year is the second half of the span every time. That is the whole
// rule, and it is why the rule is safe: a node dated 2012 does NOT match the
// 2012-13 season, which also begins in 2012.
//
// These five matter more than their number suggests. They carry 30 to 40 sources
// each, so they are among the few entities in the corpus that can reach the
// twelve-distinct-source floor at all.
import { describe, expect, it } from "vitest";
import { subjectMatches } from "../../../scripts/hydrate/subject-match.mjs";

const football = (extract = "Manchester City won the Premier League.") => ({ category: "Football", extract });

describe("a football honour and its season article", () => {
  it.each([
    ["Manchester City's 2012 title", "2011–12 Manchester City F.C. season"],
    ["Manchester United's 1999 treble", "1998–99 Manchester United F.C. season"],
    ["Oldham Athletic's 1991 promotion", "1990–91 Oldham Athletic A.F.C. season"],
    ["Wigan Athletic's 2013 FA Cup", "2012–13 Wigan Athletic F.C. season"],
    ["Manchester City's 2023 treble", "2022–23 Manchester City F.C. season"],
  ])("accepts %s against %s", (label, title) => {
    expect(subjectMatches(label, title, football(`${label.split("'")[0]} in Manchester.`))).toBe(true);
  });

  it("refuses the season that BEGINS in the node's year", () => {
    expect(subjectMatches("Manchester City's 2012 title", "2012–13 Manchester City F.C. season", football())).toBe(false);
  });

  it("refuses another club's season of the same years", () => {
    expect(subjectMatches("Manchester City's 2012 title", "2011–12 Manchester United F.C. season", football())).toBe(false);
  });

  it("refuses a club's own article, which is not a season", () => {
    expect(subjectMatches("Bolton Wanderers in the UEFA Cup", "Bolton Wanderers F.C.", football("Bolton Wanderers, Manchester."))).toBe(false);
  });

  it("refuses a club node taking a season article, since a club is not a season", () => {
    expect(subjectMatches("Manchester City", "2011–12 Manchester City F.C. season", football())).toBe(false);
  });

  it("refuses the same pair when the node is not Football", () => {
    expect(subjectMatches("Manchester City's 2012 title", "2011–12 Manchester City F.C. season",
      { category: "Music", extract: "Manchester City won the Premier League." })).toBe(false);
  });

  it("refuses when the article has no tie to Greater Manchester", () => {
    expect(subjectMatches("Manchester City's 2012 title", "2011–12 Manchester City F.C. season",
      { category: "Football", extract: "A season in a league." })).toBe(false);
  });

  it("refuses with no node at all, because the rule needs the category", () => {
    expect(subjectMatches("Manchester City's 2012 title", "2011–12 Manchester City F.C. season")).toBe(false);
  });
});
