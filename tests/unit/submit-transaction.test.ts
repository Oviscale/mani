import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SanitizedSubmission } from "@/lib/http/sanitize";

const { directPoolMock, logMock } = vi.hoisted(() => ({ directPoolMock: vi.fn(), logMock: vi.fn() }));

vi.mock("@/lib/db/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/db/client")>()),
  directPool: directPoolMock,
}));
vi.mock("@/lib/log", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/log")>()),
  log: logMock,
}));

import { DbUnavailableError } from "@/lib/db/client";
import { submitEntity } from "@/lib/db/submit-repo";

type FakeOptions = {
  failWhen?: (text: string) => unknown;
  entityRows?: unknown[];
  connectError?: unknown;
  endError?: unknown;
};

/** A scripted PoolClient: every query is recorded, and failWhen decides which ones throw. */
function fakePool(opts: FakeOptions = {}) {
  const queries: { text: string; values: unknown[] }[] = [];
  const client = {
    query: vi.fn(async (text: string, values: unknown[] = []) => {
      queries.push({ text, values });
      const failure = opts.failWhen?.(text);
      if (failure !== undefined) throw failure;
      if (text.startsWith("insert into entities")) return { rows: opts.entityRows ?? [{ id: 42 }] };
      return { rows: [] };
    }),
    release: vi.fn(),
  };
  const pool = {
    connect: vi.fn(async () => {
      if (opts.connectError !== undefined) throw opts.connectError;
      return client;
    }),
    end: vi.fn(async () => {
      if (opts.endError !== undefined) throw opts.endError;
    }),
  };
  return { pool, client, queries };
}

/** The statement kind in order: "begin", "contributors", "entities", "decision_ledger", "commit", "rollback". */
function kinds(queries: { text: string }[]): string[] {
  return queries.map((q) => (q.text.startsWith("insert into ") ? (q.text.split(" ")[2] ?? "") : q.text));
}

const input: SanitizedSubmission = {
  category: "Music",
  name: "The Haçienda",
  where: "Whitworth Street",
  when: "1982/1997",
  source: "Factory Records catalogue FAC 51",
  injectionFlagged: false,
};

function useFakePool(opts: FakeOptions = {}) {
  const fake = fakePool(opts);
  directPoolMock.mockReturnValue(fake.pool);
  return fake;
}

beforeEach(() => {
  directPoolMock.mockReset();
  logMock.mockReset();
});

describe("submitEntity: success path", () => {
  it("runs begin, contributor upsert, entity insert, ledger insert, then commit, in that order", async () => {
    const { queries } = useFakePool();
    await submitEntity(input);
    expect(kinds(queries)).toEqual(["begin", "contributors", "entities", "decision_ledger", "commit"]);
  });

  it("returns the id of the inserted entity", async () => {
    useFakePool();
    await expect(submitEntity(input)).resolves.toEqual({ id: 42 });
  });

  it("releases the client without an error on success", async () => {
    const { client } = useFakePool();
    await submitEntity(input);
    expect(client.release).toHaveBeenCalledWith();
  });

  it("ends the pool on success", async () => {
    const { pool } = useFakePool();
    await submitEntity(input);
    expect(pool.end).toHaveBeenCalledTimes(1);
  });
});

describe("submitEntity: rollback paths", () => {
  it("rolls back and never commits when the entity insert throws", async () => {
    const { queries } = useFakePool({
      failWhen: (text) => (text.startsWith("insert into entities") ? new Error("entity boom") : undefined),
    });
    await expect(submitEntity(input)).rejects.toThrow("entity boom");
    expect(kinds(queries)).toContain("rollback");
    expect(kinds(queries)).not.toContain("commit");
  });

  it("rolls back and never commits when the ledger insert throws", async () => {
    const { queries } = useFakePool({
      failWhen: (text) => (text.startsWith("insert into decision_ledger") ? new Error("ledger boom") : undefined),
    });
    await expect(submitEntity(input)).rejects.toThrow("ledger boom");
    expect(kinds(queries)).toContain("rollback");
    expect(kinds(queries)).not.toContain("commit");
  });

  it("rolls back and never commits when the entity id guard fails", async () => {
    const { queries } = useFakePool({ entityRows: [] });
    await expect(submitEntity(input)).rejects.toThrow("entity insert returned no id");
    expect(kinds(queries)).toContain("rollback");
    expect(kinds(queries)).not.toContain("commit");
  });

  it("surfaces the original error when the rollback also rejects", async () => {
    const original = new Error("entity boom");
    useFakePool({
      failWhen: (text) => {
        if (text === "rollback") return new Error("rollback broke");
        return text.startsWith("insert into entities") ? original : undefined;
      },
    });
    await expect(submitEntity(input)).rejects.toBe(original);
  });

  it("logs a failed rollback instead of swallowing it", async () => {
    useFakePool({
      failWhen: (text) => {
        if (text === "rollback") return new Error("rollback broke");
        return text.startsWith("insert into entities") ? new Error("entity boom") : undefined;
      },
    });
    await submitEntity(input).catch(() => undefined);
    expect(logMock).toHaveBeenCalledWith("error", "transaction rollback failed", expect.any(Object));
  });
});

describe("submitEntity: client and pool lifecycle", () => {
  it("releases the client with the error (destroying it) when a write fails", async () => {
    const boom = new Error("entity boom");
    const { client } = useFakePool({
      failWhen: (text) => (text.startsWith("insert into entities") ? boom : undefined),
    });
    await submitEntity(input).catch(() => undefined);
    expect(client.release).toHaveBeenCalledWith(boom);
  });

  it("ends the pool even when the write fails", async () => {
    const { pool } = useFakePool({
      failWhen: (text) => (text.startsWith("insert into entities") ? new Error("entity boom") : undefined),
    });
    await submitEntity(input).catch(() => undefined);
    expect(pool.end).toHaveBeenCalledTimes(1);
  });

  it("ends the pool when connect fails", async () => {
    const { pool } = useFakePool({ connectError: new Error("ECONNREFUSED") });
    await submitEntity(input).catch(() => undefined);
    expect(pool.end).toHaveBeenCalledTimes(1);
  });

  it("logs a failed pool.end and still resolves with the id", async () => {
    useFakePool({ endError: new Error("end broke") });
    await expect(submitEntity(input)).resolves.toEqual({ id: 42 });
    expect(logMock).toHaveBeenCalledWith("error", "pool end failed", expect.any(Object));
  });
});

describe("submitEntity: error classification", () => {
  it("reports a failed connect as DbUnavailableError", async () => {
    useFakePool({ connectError: new Error("ECONNREFUSED") });
    await expect(submitEntity(input)).rejects.toBeInstanceOf(DbUnavailableError);
  });

  it.each([
    ["08006", "connection failure"],
    ["57P01", "admin shutdown"],
    ["53300", "too many connections"],
  ])("maps transient SQLSTATE %s (%s) to DbUnavailableError", async (code) => {
    useFakePool({
      failWhen: (text) =>
        text.startsWith("insert into entities") ? Object.assign(new Error("transient"), { code }) : undefined,
    });
    await expect(submitEntity(input)).rejects.toBeInstanceOf(DbUnavailableError);
  });

  it("maps a socket reset (ECONNRESET) to DbUnavailableError", async () => {
    useFakePool({
      failWhen: (text) =>
        text.startsWith("insert into entities") ? Object.assign(new Error("reset"), { code: "ECONNRESET" }) : undefined,
    });
    await expect(submitEntity(input)).rejects.toBeInstanceOf(DbUnavailableError);
  });

  it.each([
    ["23502", "not-null violation"],
    ["23514", "check constraint"],
    ["22001", "value too long"],
    ["42501", "permission denied"],
  ])("rethrows permanent SQLSTATE %s (%s) unchanged, not as DbUnavailableError", async (code) => {
    const pgError = Object.assign(new Error("pg says no"), { code });
    useFakePool({
      failWhen: (text) => (text.startsWith("insert into entities") ? pgError : undefined),
    });
    const caught = await submitEntity(input).catch((e: unknown) => e);
    expect(caught).toBe(pgError);
    expect(caught).not.toBeInstanceOf(DbUnavailableError);
    expect((caught as { code: string }).code).toBe(code);
  });

  it("does not reclassify a bug (no SQLSTATE) as unavailable", async () => {
    useFakePool({ entityRows: [] });
    const caught = await submitEntity(input).catch((e: unknown) => e);
    expect(caught).not.toBeInstanceOf(DbUnavailableError);
    expect(caught).toBeInstanceOf(Error);
  });
});

describe("submitEntity: SQL injection regression", () => {
  const hostile = "x'); drop table entities; --";

  it("passes a hostile name only as a bound value, never in the SQL text", async () => {
    const { queries } = useFakePool();
    await submitEntity({ ...input, name: hostile });
    const entity = queries.find((q) => q.text.startsWith("insert into entities"));
    expect(entity?.values).toContain(hostile);
    expect(entity?.text).not.toContain("drop table");
  });

  it("uses one placeholder per bound value on every statement", async () => {
    const { queries } = useFakePool();
    await submitEntity({ ...input, name: hostile });
    for (const q of queries.filter((x) => x.text.startsWith("insert into"))) {
      expect(q.text.match(/\$\d+/g) ?? []).toHaveLength(q.values.length);
    }
  });
});
