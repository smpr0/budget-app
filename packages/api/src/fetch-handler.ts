import { fetchRequestHandler } from "@trpc/server/adapters/fetch";

import { describeApiError } from "./error-log";
import { appRouter } from "./root";
import { createTRPCContext } from "./trpc";

/** Serves the API over HTTP for any fetch-based runtime (Next.js route handlers, Expo API routes). */
export function handleTRPCRequest(req: Request, endpoint: string) {
  return fetchRequestHandler({
    endpoint,
    req,
    router: appRouter,
    createContext: () => createTRPCContext({ headers: req.headers }),
    onError: ({ path, error }) => {
      // Never log the message or the cause itself: they can hold SQL parameters (transaction data) or tokens.
      const line = describeApiError(path, error);
      if (line) console.error(line);
      // Opt in to the full error while debugging on your own machine only.
      if (line && process.env.NODE_ENV === "development" && process.env.DEBUG_API_ERRORS === "1") {
        console.error(error.message, error.cause ?? "");
      }
    },
  });
}
