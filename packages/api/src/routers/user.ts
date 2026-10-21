import { createTRPCRouter, protectedProcedure } from "../trpc";

export const userRouter = createTRPCRouter({
  me: protectedProcedure.query(({ ctx }) => {
    const { id, name, email, image, createdAt } = ctx.session.user;
    return { id, name, email, image, createdAt };
  }),
});
