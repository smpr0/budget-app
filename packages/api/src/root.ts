import { accountRouter } from "./routers/account";
import { categoryRouter } from "./routers/category";
import { dashboardRouter } from "./routers/dashboard";
import { ruleRouter } from "./routers/rule";
import { transactionRouter } from "./routers/transaction";
import { transferRouter } from "./routers/transfer";
import { userRouter } from "./routers/user";
import { createCallerFactory, createTRPCRouter } from "./trpc";

export const appRouter = createTRPCRouter({
  account: accountRouter,
  category: categoryRouter,
  dashboard: dashboardRouter,
  rule: ruleRouter,
  transaction: transactionRouter,
  transfer: transferRouter,
  user: userRouter,
});

export type AppRouter = typeof appRouter;

export const createCaller = createCallerFactory(appRouter);
