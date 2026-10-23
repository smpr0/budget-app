/** A household holds at most this many people. */
export const MAX_HOUSEHOLD_MEMBERS = 5;
/** An invite link stops working after this many days. */
export const INVITE_DAYS = 7;
/** The owner can have this many unused invite links at a time. */
export const MAX_ACTIVE_INVITES = 5;

const DAY_MS = 86_400_000;

export type InviteState = "valid" | "used" | "revoked" | "expired";

/** Whether an invite link can still be used, and if not why. Used and revoked win over expired. */
export function inviteState(invite: { expiresAt: Date; usedAt: Date | null; revokedAt: Date | null }, now: Date): InviteState {
  if (invite.usedAt) return "used";
  if (invite.revokedAt) return "revoked";
  return invite.expiresAt.getTime() > now.getTime() ? "valid" : "expired";
}

export function inviteExpiry(now: Date): Date {
  return new Date(now.getTime() + INVITE_DAYS * DAY_MS);
}

/** What someone has in their own household before they join another: any of these would have to be merged. */
export type OwnHouseholdContents = {
  accounts: number;
  transactions: number;
  budgets: number;
  goals: number;
  rules: number;
  recurringItems: number;
};

const PLURAL: Record<keyof OwnHouseholdContents, string> = {
  accounts: "accounts",
  transactions: "transactions",
  budgets: "budgets",
  goals: "goals",
  rules: "rules",
  recurringItems: "bills",
};

/**
 * Reasons someone can't join a household yet. Joining replaces their own (empty) household, so it only works on a
 * fresh account: nothing is merged. An empty list means they can join.
 */
export function joinBlockers(input: { ownMembers: number; contents: OwnHouseholdContents; targetMembers: number }): string[] {
  const reasons: string[] = [];
  if (input.ownMembers > 1) reasons.push("You are already in a household with other people. Leave it first.");
  const used = (Object.keys(PLURAL) as (keyof OwnHouseholdContents)[]).filter((key) => input.contents[key] > 0);
  if (used.length > 0) {
    reasons.push(
      `Your account already has ${used.map((key) => PLURAL[key]).join(", ")}. To join a household you need a fresh account, so nothing has to be merged.`,
    );
  }
  if (input.targetMembers >= MAX_HOUSEHOLD_MEMBERS) reasons.push(`This household is full (${MAX_HOUSEHOLD_MEMBERS} people).`);
  return reasons;
}

/** "1 private account hidden" for the note under totals, or null when nothing is hidden. */
export function hiddenAccountsNote(hidden: number): string | null {
  if (hidden <= 0) return null;
  return `${hidden} private account${hidden === 1 ? "" : "s"} hidden`;
}
