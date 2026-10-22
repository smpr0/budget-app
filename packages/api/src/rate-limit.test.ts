import { beforeAll, describe, expect, it } from "vitest";

import { createRateLimiter } from "./rate-limit";
import { callerFor, createTestDb, createUser } from "./test-utils";
import type { Database } from "@budget/db";

describe("createRateLimiter", () => {
  const limit = { max: 3, windowMs: 1000 };

  it("allows up to the maximum, then refuses", () => {
    let time = 0;
    const limiter = createRateLimiter(() => time);
    expect([1, 2, 3].map(() => limiter.check("k", limit).allowed)).toEqual([true, true, true]);
    expect(limiter.check("k", limit)).toEqual({ allowed: false, retryAfterMs: 1000 });
    time = 400;
    expect(limiter.check("k", limit)).toEqual({ allowed: false, retryAfterMs: 600 });
  });

  it("lets calls through again as the window slides", () => {
    let time = 0;
    const limiter = createRateLimiter(() => time);
    limiter.check("k", limit);
    time = 500;
    limiter.check("k", limit);
    limiter.check("k", limit);
    expect(limiter.check("k", limit).allowed).toBe(false);
    time = 1001; // the first call has left the window
    expect(limiter.check("k", limit).allowed).toBe(true);
    expect(limiter.check("k", limit).allowed).toBe(false);
  });

  it("counts each key separately", () => {
    const limiter = createRateLimiter(() => 0);
    for (let i = 0; i < 3; i++) limiter.check("a", limit);
    expect(limiter.check("a", limit).allowed).toBe(false);
    expect(limiter.check("b", limit).allowed).toBe(true);
  });

  it("does not count refused calls against the person", () => {
    let time = 0;
    const limiter = createRateLimiter(() => time);
    for (let i = 0; i < 10; i++) limiter.check("k", limit);
    time = 1001;
    expect(limiter.check("k", limit).allowed).toBe(true);
  });
});

describe("limited procedures", () => {
  let db: Database;
  beforeAll(async () => {
    db = await createTestDb();
  });

  it("stops one user's 31st scan in a minute but not another user's", async () => {
    const alice = callerFor(db, await createUser(db, "Alice"));
    const bob = callerFor(db, await createUser(db, "Bob"));
    for (let i = 0; i < 30; i++) await alice.recurring.scan();
    await expect(alice.recurring.scan()).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS", message: expect.stringContaining("Try again in") });
    await expect(bob.recurring.scan()).resolves.toBeDefined();
  });

  it("applies to the calls that reach the bank, even when bank sync is off", async () => {
    const user = callerFor(db, await createUser(db, "Carol"));
    for (let i = 0; i < 10; i++) await expect(user.bank.sync({ id: "x" })).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    await expect(user.bank.sync({ id: "x" })).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
  });
});
