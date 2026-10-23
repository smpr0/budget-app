import { describe, expect, it } from "vitest";

import { hiddenAccountsNote, inviteExpiry, inviteState, joinBlockers, MAX_HOUSEHOLD_MEMBERS, type OwnHouseholdContents } from "./households";

const now = new Date("2026-10-22T12:00:00Z");
const empty: OwnHouseholdContents = { accounts: 0, transactions: 0, budgets: 0, goals: 0, rules: 0, recurringItems: 0 };

describe("inviteState", () => {
  const base = { expiresAt: new Date("2026-10-25T12:00:00Z"), usedAt: null, revokedAt: null };

  it("is valid until it expires, and expired from that moment on", () => {
    expect(inviteState(base, now)).toBe("valid");
    expect(inviteState({ ...base, expiresAt: now }, now)).toBe("expired");
    expect(inviteState({ ...base, expiresAt: new Date("2026-10-21T00:00:00Z") }, now)).toBe("expired");
  });

  it("says used or revoked even for an expired invite", () => {
    const expired = new Date("2026-10-01T00:00:00Z");
    expect(inviteState({ ...base, usedAt: now }, now)).toBe("used");
    expect(inviteState({ ...base, revokedAt: now }, now)).toBe("revoked");
    expect(inviteState({ expiresAt: expired, usedAt: now, revokedAt: now }, now)).toBe("used");
    expect(inviteState({ expiresAt: expired, usedAt: null, revokedAt: now }, now)).toBe("revoked");
  });
});

describe("inviteExpiry", () => {
  it("is seven days later", () => {
    expect(inviteExpiry(now).toISOString()).toBe("2026-10-29T12:00:00.000Z");
  });
});

describe("joinBlockers", () => {
  it("lets a fresh account join a household with room", () => {
    expect(joinBlockers({ ownMembers: 1, contents: empty, targetMembers: 1 })).toEqual([]);
    expect(joinBlockers({ ownMembers: 1, contents: empty, targetMembers: MAX_HOUSEHOLD_MEMBERS - 1 })).toEqual([]);
  });

  it("blocks an account that already has data, naming what it has", () => {
    const [reason] = joinBlockers({ ownMembers: 1, contents: { ...empty, accounts: 2, recurringItems: 1 }, targetMembers: 1 });
    expect(reason).toContain("accounts, bills");
    expect(reason).toContain("fresh account");
  });

  it("blocks someone already sharing a household", () => {
    expect(joinBlockers({ ownMembers: 2, contents: empty, targetMembers: 1 })[0]).toContain("Leave it first");
  });

  it("blocks a full household", () => {
    expect(joinBlockers({ ownMembers: 1, contents: empty, targetMembers: MAX_HOUSEHOLD_MEMBERS })[0]).toContain("full");
  });

  it("lists every reason", () => {
    expect(joinBlockers({ ownMembers: 3, contents: { ...empty, goals: 1 }, targetMembers: MAX_HOUSEHOLD_MEMBERS })).toHaveLength(3);
  });
});

describe("hiddenAccountsNote", () => {
  it("is empty when nothing is hidden", () => {
    expect(hiddenAccountsNote(0)).toBeNull();
    expect(hiddenAccountsNote(-1)).toBeNull();
  });

  it("is singular and plural", () => {
    expect(hiddenAccountsNote(1)).toBe("1 private account hidden");
    expect(hiddenAccountsNote(3)).toBe("3 private accounts hidden");
  });
});
