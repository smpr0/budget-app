import { formatDateString, inviteExpiry, inviteState, MAX_ACTIVE_INVITES, MAX_HOUSEHOLD_MEMBERS, toUtcDateString } from "@budget/core";
import { and, desc, eq, householdInvites, householdMembers, households, isNull, user } from "@budget/db";
import { householdInviteEmail } from "@budget/email";
import { householdInviteInput, householdMemberInput, householdRenameInput, householdTokenInput, idInput } from "@budget/validators";
import { TRPCError } from "@trpc/server";

import {
  findInvite,
  hashInviteToken,
  inTransaction,
  joinHousehold,
  joinProblems,
  memberCount,
  moveMemberOut,
  newInviteToken,
  roleOf,
  webBaseUrl,
} from "../households";
import { createTRPCRouter, limitedNonDemoProcedure, nonDemoProcedure, protectedProcedure } from "../trpc";

/** Invite previews and joins take a secret from the client, so they are limited like a login. */
const JOIN_LIMIT = { max: 10, windowMs: 60_000 };
/** Creating a link can send an email, so it is limited too. */
const INVITE_LIMIT = { max: 10, windowMs: 60_000 };

type Ctx = Parameters<Parameters<typeof protectedProcedure.query>[0]>[0]["ctx"];

async function requireOwner(ctx: Ctx) {
  if ((await roleOf(ctx.db, ctx.scope.userId)) !== "owner") {
    throw new TRPCError({ code: "FORBIDDEN", message: "Only the owner of the household can do that." });
  }
}

/** A member of the caller's own household, other than the caller. */
async function findOtherMember(ctx: Ctx, userId: string) {
  const [member] = await ctx.db
    .select({ userId: householdMembers.userId, name: user.name })
    .from(householdMembers)
    .innerJoin(user, eq(user.id, householdMembers.userId))
    .where(and(eq(householdMembers.userId, userId), eq(householdMembers.householdId, ctx.scope.householdId)));
  if (!member || member.userId === ctx.scope.userId) throw new TRPCError({ code: "NOT_FOUND", message: "Member not found" });
  return member;
}

export const householdRouter = createTRPCRouter({
  /** The caller's household: its members, and (for the owner) the invite links that can still be used. */
  get: protectedProcedure.query(async ({ ctx }) => {
    const { userId, householdId } = ctx.scope;
    const [household] = await ctx.db.select().from(households).where(eq(households.id, householdId));
    const members = await ctx.db
      .select({ userId: householdMembers.userId, name: user.name, role: householdMembers.role, joinedAt: householdMembers.joinedAt })
      .from(householdMembers)
      .innerJoin(user, eq(user.id, householdMembers.userId))
      .where(eq(householdMembers.householdId, householdId))
      .orderBy(householdMembers.joinedAt);
    const isOwner = members.some((member) => member.userId === userId && member.role === "owner");

    const now = new Date();
    const invites = isOwner
      ? (
          await ctx.db
            .select({ id: householdInvites.id, createdAt: householdInvites.createdAt, expiresAt: householdInvites.expiresAt, usedAt: householdInvites.usedAt, revokedAt: householdInvites.revokedAt })
            .from(householdInvites)
            .where(eq(householdInvites.householdId, householdId))
            .orderBy(desc(householdInvites.createdAt))
        )
          .filter((invite) => inviteState(invite, now) === "valid")
          .map(({ id, createdAt, expiresAt }) => ({ id, createdAt, expiresAt }))
      : [];

    return {
      id: household!.id,
      name: household!.name,
      isOwner,
      maxMembers: MAX_HOUSEHOLD_MEMBERS,
      members: members.map((member) => ({ ...member, isYou: member.userId === userId })),
      invites,
    };
  }),

  rename: nonDemoProcedure.input(householdRenameInput).mutation(async ({ ctx, input }) => {
    await requireOwner(ctx);
    await ctx.db.update(households).set({ name: input.name }).where(eq(households.id, ctx.scope.householdId));
    return { name: input.name };
  }),

  /**
   * A new invite link for the owner to send. The secret token is returned once and never stored (only its hash is), so
   * it can't be shown again: create another if it is lost.
   */
  createInvite: limitedNonDemoProcedure("household.createInvite", INVITE_LIMIT).input(householdInviteInput).mutation(async ({ ctx, input }) => {
    await requireOwner(ctx);
    const { userId, householdId } = ctx.scope;
    const now = new Date();

    const existing = await ctx.db.select().from(householdInvites).where(eq(householdInvites.householdId, householdId));
    if (existing.filter((invite) => inviteState(invite, now) === "valid").length >= MAX_ACTIVE_INVITES) {
      throw new TRPCError({ code: "BAD_REQUEST", message: `You already have ${MAX_ACTIVE_INVITES} open invite links. Revoke one first.` });
    }
    if ((await memberCount(ctx.db, householdId)) >= MAX_HOUSEHOLD_MEMBERS) {
      throw new TRPCError({ code: "BAD_REQUEST", message: `A household holds at most ${MAX_HOUSEHOLD_MEMBERS} people.` });
    }

    const token = newInviteToken();
    const expiresAt = inviteExpiry(now);
    const [invite] = await ctx.db
      .insert(householdInvites)
      .values({ householdId, tokenHash: hashInviteToken(token), createdBy: userId, expiresAt })
      .returning({ id: householdInvites.id });

    // With an address, the link is also emailed. A failure doesn't lose the invite: the owner can still copy the link.
    let emailed = false;
    if (input?.email) {
      const [household] = await ctx.db.select({ name: households.name }).from(households).where(eq(households.id, householdId));
      try {
        await ctx.email.send(
          householdInviteEmail({
            to: input.email,
            inviterName: ctx.session.user.name,
            householdName: household!.name,
            url: `${webBaseUrl()}/join/${token}`,
            expiresOn: formatDateString(toUtcDateString(expiresAt)),
          }),
        );
        emailed = true;
      } catch {
        emailed = false;
      }
    }
    return { id: invite!.id, token, expiresAt, emailed };
  }),

  revokeInvite: nonDemoProcedure.input(idInput).mutation(async ({ ctx, input }) => {
    await requireOwner(ctx);
    const revoked = await ctx.db
      .update(householdInvites)
      .set({ revokedAt: new Date() })
      .where(and(eq(householdInvites.id, input.id), eq(householdInvites.householdId, ctx.scope.householdId), isNull(householdInvites.usedAt)))
      .returning({ id: householdInvites.id });
    if (revoked.length === 0) throw new TRPCError({ code: "NOT_FOUND", message: "Invite not found" });
    return { id: input.id };
  }),

  /** What the join page shows before someone accepts: whose household it is, and whether this account can join. */
  previewInvite: limitedNonDemoProcedure("household.previewInvite", JOIN_LIMIT).input(householdTokenInput).query(async ({ ctx, input }) => {
    const invite = await findInvite(ctx.db, input.token);
    if (!invite || inviteState(invite, new Date()) !== "valid") {
      throw new TRPCError({ code: "NOT_FOUND", message: "This invite link isn't valid any more. Ask for a new one." });
    }
    const [household] = await ctx.db
      .select({ name: households.name, ownerName: user.name })
      .from(households)
      .innerJoin(user, eq(user.id, households.ownerId))
      .where(eq(households.id, invite.householdId));
    const alreadyIn = invite.householdId === ctx.scope.householdId;
    const problems = alreadyIn ? ["You are already in this household."] : await joinProblems(ctx.db, ctx.scope.householdId, invite.householdId);
    return { householdName: household!.name, ownerName: household!.ownerName, canJoin: problems.length === 0, problems };
  }),

  join: limitedNonDemoProcedure("household.join", JOIN_LIMIT).input(householdTokenInput).mutation(({ ctx, input }) =>
    joinHousehold(ctx.db, ctx.scope.userId, ctx.scope.householdId, input.token, new Date()),
  ),

  /** Leave a shared household. Your own accounts and their transactions come with you to a new household. */
  leave: nonDemoProcedure.mutation(async ({ ctx }) => {
    const { userId, householdId } = ctx.scope;
    if ((await memberCount(ctx.db, householdId)) <= 1) throw new TRPCError({ code: "BAD_REQUEST", message: "You are the only person in your household." });
    if ((await roleOf(ctx.db, userId)) === "owner") {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Hand the household over to someone else before you leave it." });
    }
    return { householdId: await moveMemberOut(ctx.db, userId, householdId, ctx.session.user.name) };
  }),

  /** The owner removes someone. They keep their own accounts and transactions, in a household of their own. */
  removeMember: nonDemoProcedure.input(householdMemberInput).mutation(async ({ ctx, input }) => {
    await requireOwner(ctx);
    const member = await findOtherMember(ctx, input.userId);
    await moveMemberOut(ctx.db, member.userId, ctx.scope.householdId, member.name);
    return { userId: member.userId };
  }),

  /** Makes another member the owner; the caller becomes a member. */
  transferOwnership: nonDemoProcedure.input(householdMemberInput).mutation(async ({ ctx, input }) => {
    await requireOwner(ctx);
    const member = await findOtherMember(ctx, input.userId);
    await inTransaction(ctx.db, async (tx) => {
      await tx.update(householdMembers).set({ role: "member" }).where(eq(householdMembers.userId, ctx.scope.userId));
      await tx.update(householdMembers).set({ role: "owner" }).where(eq(householdMembers.userId, member.userId));
      await tx.update(households).set({ ownerId: member.userId }).where(eq(households.id, ctx.scope.householdId));
    });
    return { userId: member.userId };
  }),
});
