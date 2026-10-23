import { isLiability } from "@budget/core";
import { accounts, and, eq, equityCompanies, equityGrants } from "@budget/db";
import { equityCompanyInput, equityCompanyUpdateInput, equityGrantInput, idInput } from "@budget/validators";
import { TRPCError } from "@trpc/server";
import { z } from "zod";

import { listCompaniesWithValues, syncEquityBalances, todayUtc } from "../equity";
import { inTransaction } from "../households";
import { assertOwnsAccount } from "../ownership";
import { visibleAccount } from "../queries";
import { createTRPCRouter, protectedProcedure } from "../trpc";

const grantIdInput = z.object({ id: z.string().min(1).max(64) });

export const equityRouter = createTRPCRouter({
  /**
   * Companies with their grants and values as of today. Reading this also brings each managed account's balance up to
   * date (vesting moves with the calendar); `balancesUpdated` tells the page to reload its balances.
   */
  list: protectedProcedure.query(async ({ ctx }) => {
    const today = todayUtc();
    const balancesUpdated = await syncEquityBalances(ctx.db, ctx.scope, today);
    return { companies: await listCompaniesWithValues(ctx.db, ctx.scope, today), balancesUpdated };
  }),

  /** Adds a company and, unless an existing asset account is named, the account that holds its value. */
  createCompany: protectedProcedure.input(equityCompanyInput).mutation(async ({ ctx, input }) => {
    const { linkedAccountId, ...fields } = input;
    if (linkedAccountId) {
      await assertOwnsAccount(ctx.db, ctx.scope, linkedAccountId);
      const [linked] = await ctx.db.select({ type: accounts.type }).from(accounts).where(and(eq(accounts.id, linkedAccountId), visibleAccount(ctx.scope)));
      if (!linked || isLiability(linked.type)) throw new TRPCError({ code: "BAD_REQUEST", message: "Choose an asset account." });
    }

    const company = await inTransaction(ctx.db, async (tx) => {
      let accountId = linkedAccountId;
      if (!accountId) {
        const [account] = await tx
          .insert(accounts)
          .values({ name: fields.name, type: "company_equity", institution: null, openingBalanceCents: 0, userId: ctx.scope.userId, householdId: ctx.scope.householdId })
          .returning({ id: accounts.id });
        accountId = account!.id;
      }
      const [created] = await tx
        .insert(equityCompanies)
        .values({ ...fields, accountId, managesAccount: linkedAccountId === null, userId: ctx.scope.userId, householdId: ctx.scope.householdId })
        .returning();
      return created!;
    });
    return company;
  }),

  /** Edits a company's details and prices. Its valuation method and account never change. */
  updateCompany: protectedProcedure.input(equityCompanyUpdateInput).mutation(async ({ ctx, input }) => {
    const { id, ...fields } = input;
    const [existing] = await ctx.db
      .select()
      .from(equityCompanies)
      .where(and(eq(equityCompanies.id, id), eq(equityCompanies.householdId, ctx.scope.householdId)));
    if (!existing) throw new TRPCError({ code: "NOT_FOUND", message: "Company not found" });
    await assertOwnsAccount(ctx.db, ctx.scope, existing.accountId);

    const [company] = await ctx.db
      .update(equityCompanies)
      .set(fields)
      .where(and(eq(equityCompanies.id, id), eq(equityCompanies.householdId, ctx.scope.householdId)))
      .returning();
    if (existing.managesAccount && fields.name !== existing.name) {
      await ctx.db.update(accounts).set({ name: fields.name }).where(and(eq(accounts.id, existing.accountId), visibleAccount(ctx.scope)));
    }
    await syncEquityBalances(ctx.db, ctx.scope, todayUtc(), id);
    return company!;
  }),

  /** Removes a company and its grants, and the account made for it. A linked account is kept as it was. */
  deleteCompany: protectedProcedure.input(idInput).mutation(async ({ ctx, input }) => {
    const [existing] = await ctx.db
      .select()
      .from(equityCompanies)
      .where(and(eq(equityCompanies.id, input.id), eq(equityCompanies.householdId, ctx.scope.householdId)));
    if (!existing) throw new TRPCError({ code: "NOT_FOUND", message: "Company not found" });
    await assertOwnsAccount(ctx.db, ctx.scope, existing.accountId);

    await ctx.db.delete(equityCompanies).where(and(eq(equityCompanies.id, input.id), eq(equityCompanies.householdId, ctx.scope.householdId)));
    if (existing.managesAccount) {
      await ctx.db.delete(accounts).where(and(eq(accounts.id, existing.accountId), visibleAccount(ctx.scope)));
    }
    return { id: input.id };
  }),

  addGrant: protectedProcedure.input(equityGrantInput).mutation(async ({ ctx, input }) => {
    const [company] = await ctx.db
      .select()
      .from(equityCompanies)
      .where(and(eq(equityCompanies.id, input.companyId), eq(equityCompanies.householdId, ctx.scope.householdId)));
    if (!company) throw new TRPCError({ code: "NOT_FOUND", message: "Company not found" });
    await assertOwnsAccount(ctx.db, ctx.scope, company.accountId);

    const [grant] = await ctx.db
      .insert(equityGrants)
      .values({
        ...input,
        strikePriceMicros: input.type === "options" ? input.strikePriceMicros : null,
        userId: ctx.scope.userId,
        householdId: ctx.scope.householdId,
      })
      .returning();
    await syncEquityBalances(ctx.db, ctx.scope, todayUtc(), company.id);
    return grant!;
  }),

  deleteGrant: protectedProcedure.input(grantIdInput).mutation(async ({ ctx, input }) => {
    const [grant] = await ctx.db
      .select()
      .from(equityGrants)
      .where(and(eq(equityGrants.id, input.id), eq(equityGrants.householdId, ctx.scope.householdId)));
    if (!grant) throw new TRPCError({ code: "NOT_FOUND", message: "Grant not found" });
    const [company] = await ctx.db.select().from(equityCompanies).where(and(eq(equityCompanies.id, grant.companyId), eq(equityCompanies.householdId, ctx.scope.householdId)));
    if (!company) throw new TRPCError({ code: "NOT_FOUND", message: "Company not found" });
    await assertOwnsAccount(ctx.db, ctx.scope, company.accountId);

    await ctx.db.delete(equityGrants).where(and(eq(equityGrants.id, input.id), eq(equityGrants.householdId, ctx.scope.householdId)));
    await syncEquityBalances(ctx.db, ctx.scope, todayUtc(), company.id);
    return { id: input.id };
  }),
});
