import { fetchRequestHandler } from "@trpc/server/adapters/fetch";

import { appRouter } from "./root";
import { createTRPCContext } from "./trpc";

/** Serves the API over HTTP for any fetch-based runtime (Next.js route handlers, Expo API routes). */
export function handleTRPCRequest(req: Request, endpoint: string) {
  return fetchRequestHandler({
    endpoint,
    req,
    router: appRouter,
    createContext: () => createTRPCContext({ headers: req.headers }),
    onError:
      process.env.NODE_ENV === "development"
        ? ({ path, error }) => {
            // Database errors arrive wrapped; the real reason is in `cause`.
            const cause = error.cause instanceof Error ? error.cause.cause ?? error.cause : undefined;
            console.error(`tRPC error on ${path ?? "<no-path>"}:`, error.message, cause ?? "");
          }
        : undefined,
  });
}
