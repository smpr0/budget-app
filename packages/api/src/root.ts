import { accountRouter } from "./routers/account";
import { bankRouter } from "./routers/bank";
import { budgetRouter } from "./routers/budget";
import { cashFlowRouter } from "./routers/cash-flow";
import { categoryRouter } from "./routers/category";
import { dashboardRouter } from "./routers/dashboard";
import { dataRouter } from "./routers/data";
import { equityRouter } from "./routers/equity";
import { goalRouter } from "./routers/goal";
import { demoRouter } from "./routers/demo";
import { householdRouter } from "./routers/household";
import { recurringRouter } from "./routers/recurring";
import { reportRouter } from "./routers/report";
import { ruleRouter } from "./routers/rule";
import { transactionRouter } from "./routers/transaction";
import { transferRouter } from "./routers/transfer";
import { userRouter } from "./routers/user";
import { createCallerFactory, createTRPCRouter } from "./trpc";

export const appRouter = createTRPCRouter({
  account: accountRouter,
  bank: bankRouter,
  budget: budgetRouter,
  cashFlow: cashFlowRouter,
  category: categoryRouter,
  dashboard: dashboardRouter,
  data: dataRouter,
  equity: equityRouter,
  demo: demoRouter,
  goal: goalRouter,
  household: householdRouter,
  recurring: recurringRouter,
  report: reportRouter,
  rule: ruleRouter,
  transaction: transactionRouter,
  transfer: transferRouter,
  user: userRouter,
});

export type AppRouter = typeof appRouter;

export const createCaller = createCallerFactory(appRouter);
