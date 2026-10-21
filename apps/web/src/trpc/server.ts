import "server-only";

import { createCaller, createTRPCContext } from "@budget/api";
import { headers } from "next/headers";
import { cache } from "react";

/**
 * Call tRPC procedures directly from Server Components (no HTTP hop).
 * Reads request headers, so call it inside a <Suspense> boundary.
 */
export const getApi = cache(async () => {
  const context = await createTRPCContext({ headers: await headers() });
  return createCaller(context);
});
