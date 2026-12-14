import { beforeEach, describe, expect, it, vi } from "vitest";

// The helper being right is not enough: each fetcher has to call it. The driver
// is replaced with one that answers the way the real one does, with Date objects
// for timestamptz columns, and every public fetcher is checked at its output.
const query = vi.hoisted(() => vi.fn());
vi.mock("@/lib/db/client.ts", () => ({ query }));

import {
  fetchCategoryPage,
  fetchPublishedEntity,
  fetchPublishedSlugs,
  searchPublishedEntities,
} from "@/lib/db/content-repo";

const RECORDED = new Date("2026-11-06T14:45:09.000Z");
const HYDRATED = new Date("2026-12-13T21:00:00.000Z");
const driverRow = () => ({ slug: "manchester", recorded_at: RECORDED, hydrated_at: HYDRATED, superseded_at: null });

describe("content-repo fetchers hand back ISO strings, never the driver's Date", () => {
  beforeEach(() => {
    query.mockReset();
  });

  it("fetchPublishedEntity", async () => {
    query.mockResolvedValueOnce([driverRow()]);
    const row = await fetchPublishedEntity("manchester");
    expect(row?.recorded_at).toBe("2026-11-06T14:45:09.000Z");
    expect(row?.hydrated_at).toBe("2026-12-13T21:00:00.000Z");
    expect(row?.superseded_at).toBeNull();
  });

  it("CONTROL fetchPublishedEntity still returns null when the slug matches nothing", async () => {
    query.mockResolvedValueOnce([]);
    expect(await fetchPublishedEntity("nowhere")).toBeNull();
  });

  it("fetchCategoryPage", async () => {
    query.mockImplementation(async (text: string) => (text.includes("count(*)") ? [{ count: 1 }] : [driverRow()]));
    const page = await fetchCategoryPage("Places", 10, 0);
    expect(page.total).toBe(1);
    expect(page.rows[0]?.recorded_at).toBe("2026-11-06T14:45:09.000Z");
    expect(page.rows[0]?.hydrated_at).toBe("2026-12-13T21:00:00.000Z");
  });

  it("searchPublishedEntities", async () => {
    query.mockResolvedValueOnce([driverRow()]);
    const rows = await searchPublishedEntities("man", 5);
    expect(rows[0]?.recorded_at).toBe("2026-11-06T14:45:09.000Z");
    expect(rows[0]?.hydrated_at).toBe("2026-12-13T21:00:00.000Z");
  });

  it("fetchPublishedSlugs", async () => {
    query.mockResolvedValueOnce([{ slug: "manchester", recorded_at: RECORDED }]);
    expect(await fetchPublishedSlugs()).toEqual([{ slug: "manchester", recorded_at: "2026-11-06T14:45:09.000Z" }]);
  });
});
