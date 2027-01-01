// A missing page must not advertise itself as the homepage.
//
// layout.tsx sets openGraph and twitter for the site, and not-found.tsx overrode
// only title, robots and alternates. Next merges the rest, so every 404 carried
// the homepage's og:title, og:description and og:url: a shared or crawled dead
// link rendered as a card for Manchester Mark Two itself, and og:url pointed at a
// page that is not the one that 404'd.
//
// The canonical was already overridden, for the same reason, which is why the
// comment above it in not-found.tsx exists. The og tags were the half that was
// missed - a rule tested in one direction is half a rule.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { metadata as notFound } from "@/app/not-found";
import { SITE_NAME, SITE_DESCRIPTION, PUBLIC_SITE_URL } from "@/lib/site";

// layout.tsx cannot be imported here: it calls next/font at module scope, which
// needs the Next build ("Hanken_Grotesk is not a function" under vitest). Its
// metadata is read as source instead, and the rows below assert that the 404
// differs from the site constants layout.tsx interpolates.
const LAYOUT = readFileSync(path.join(process.cwd(), "src", "app", "layout.tsx"), "utf8");

const og = (m: unknown) => (m as { openGraph?: Record<string, unknown> }).openGraph ?? {};
const tw = (m: unknown) => (m as { twitter?: Record<string, unknown> }).twitter ?? {};

describe("the 404 does not inherit the homepage's social card", () => {
  it("sets its own og:title", () => {
    expect(og(notFound).title).toBeTruthy();
    expect(og(notFound).title).not.toBe(`${SITE_NAME}: The Deep Manchester Knowledge Graph`);
    expect(og(notFound).title).not.toBe(SITE_NAME);
  });

  it("sets its own og:description", () => {
    expect(og(notFound).description).toBeTruthy();
    expect(og(notFound).description).not.toBe(SITE_DESCRIPTION);
  });

  it("sets og:url to null, so nothing is inherited", () => {
    // Asserted as null rather than merely "not the root": leaving it out is what
    // made it the root, so an absent value would pass a not-equal check while
    // still rendering the homepage's URL.
    expect(og(notFound)).toHaveProperty("url");
    expect(og(notFound).url).toBeNull();
    expect(og(notFound).url).not.toBe(PUBLIC_SITE_URL);
  });

  it("sets its own twitter title", () => {
    expect(tw(notFound).title).toBeTruthy();
    expect(tw(notFound).title).not.toBe(SITE_NAME);
  });

  it("stays out of the index", () => {
    expect(notFound.robots).toEqual({ index: false, follow: false });
  });

  it("drops the site-wide canonical, which would have named the homepage", () => {
    expect((notFound as { alternates?: { canonical?: unknown } }).alternates?.canonical).toBeNull();
  });
});

describe("CONTROL: the homepage still advertises itself", () => {
  // Otherwise the rows above would pass because layout.tsx lost its tags, not
  // because the 404 gained its own. Matched against the literal source, since
  // layout.tsx is not importable here.
  it("layout.tsx still sets openGraph with the site name, description and url", () => {
    expect(LAYOUT).toContain("openGraph:");
    expect(LAYOUT).toContain("${SITE_NAME}: The Deep Manchester Knowledge Graph");
    expect(LAYOUT).toContain("description: SITE_DESCRIPTION");
    expect(LAYOUT).toContain("url: PUBLIC_SITE_URL");
  });

  it("and still sets a twitter card", () => {
    expect(LAYOUT).toContain('card: "summary"');
  });

  it("CONTROL: the site constants are not empty", () => {
    expect(SITE_NAME).toBeTruthy();
    expect(SITE_DESCRIPTION.length).toBeGreaterThan(20);
    expect(PUBLIC_SITE_URL).toMatch(/^https?:\/\//);
  });
});
