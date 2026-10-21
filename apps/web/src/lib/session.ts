import "server-only";

import { auth } from "@budget/auth";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";

/** Current session or null. Reads cookies: call inside a <Suspense> boundary. */
export const getSession = cache(async () =>
  auth.api.getSession({ headers: await headers() }),
);

/** The signed-in user, or a redirect to /sign-in. */
export async function requireUser() {
  const session = await getSession();
  if (!session) redirect("/sign-in");
  return session.user;
}
