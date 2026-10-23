import { eq, knownDevices, type Database } from "@budget/db";
import { noteSignIn } from "@budget/auth/devices";
import { createOutbox } from "@budget/email";
import { beforeAll, describe, expect, it } from "vitest";

import { createTestDb, createUser } from "./test-utils";

let db: Database;

beforeAll(async () => {
  db = await createTestDb();
});

const CHROME_WIN = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";
const CHROME_WIN_UPDATED = CHROME_WIN.replace("130.0.0.0", "131.0.0.0");
const SAFARI_IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";

describe("new sign-in notice", () => {
  it("says nothing for the first device, then emails about a different kind of device", async () => {
    const user = await createUser(db, "Ann Lee");
    const outbox = createOutbox();

    expect(await noteSignIn(db, outbox, { userId: user.id, userAgent: CHROME_WIN, ipAddress: "198.51.100.7" })).toBe("first");
    expect(outbox.sent).toEqual([]);

    expect(await noteSignIn(db, outbox, { userId: user.id, userAgent: SAFARI_IPHONE, ipAddress: "203.0.113.9" })).toBe("new");
    // The email is sent in the background: give it a tick.
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(outbox.sent).toHaveLength(1);
    expect(outbox.sent[0]).toMatchObject({ to: user.email, subject: "New sign-in to your Budget App account" });
    expect(outbox.sent[0]!.text).toContain("Safari on iPhone");
    expect(outbox.sent[0]!.text).toContain("203.0.113.9");
    expect(outbox.sent[0]!.text).toContain("Hi Ann");
  });

  it("treats the same kind of device as known, even after a browser update", async () => {
    const user = await createUser(db);
    const outbox = createOutbox();
    await noteSignIn(db, outbox, { userId: user.id, userAgent: CHROME_WIN });
    await noteSignIn(db, outbox, { userId: user.id, userAgent: SAFARI_IPHONE });
    await new Promise((resolve) => setTimeout(resolve, 0));
    outbox.sent.length = 0;

    expect(await noteSignIn(db, outbox, { userId: user.id, userAgent: CHROME_WIN_UPDATED })).toBe("known");
    expect(await noteSignIn(db, outbox, { userId: user.id, userAgent: SAFARI_IPHONE })).toBe("known");
    expect(outbox.sent).toEqual([]);
  });

  it("keeps each person's devices apart", async () => {
    const a = await createUser(db);
    const b = await createUser(db);
    const outbox = createOutbox();
    await noteSignIn(db, outbox, { userId: a.id, userAgent: CHROME_WIN });
    // Bob's first device is Safari: not "new" just because Ann has used Chrome.
    expect(await noteSignIn(db, outbox, { userId: b.id, userAgent: SAFARI_IPHONE })).toBe("first");
    expect(outbox.sent).toEqual([]);
  });

  it("copes with two sign-ins from one new device at the same moment", async () => {
    const user = await createUser(db);
    const outbox = createOutbox();
    await noteSignIn(db, outbox, { userId: user.id, userAgent: CHROME_WIN });
    const results = await Promise.all([noteSignIn(db, outbox, { userId: user.id, userAgent: SAFARI_IPHONE }), noteSignIn(db, outbox, { userId: user.id, userAgent: SAFARI_IPHONE })]);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(results.filter((r) => r === "new")).toHaveLength(1);
    expect(outbox.sent).toHaveLength(1);
  });

  it("stores only the label of the device, not the user agent or the address", async () => {
    const user = await createUser(db);
    await noteSignIn(db, createOutbox(), { userId: user.id, userAgent: CHROME_WIN, ipAddress: "198.51.100.7" });
    const rows = await db.select().from(knownDevices).where(eq(knownDevices.userId, user.id));
    expect(rows).toHaveLength(1);
    expect(JSON.stringify(rows[0])).not.toContain("198.51.100.7");
    expect(JSON.stringify(rows[0])).not.toContain("Mozilla");
    expect(rows[0]!.label).toBe("Chrome on Windows");
  });

  it("copes with a missing user agent", async () => {
    const user = await createUser(db);
    expect(await noteSignIn(db, createOutbox(), { userId: user.id, userAgent: null })).toBe("first");
    expect((await db.select().from(knownDevices).where(eq(knownDevices.userId, user.id)))[0]!.label).toBe("Unknown device");
  });
});