import type { AppRouter } from "@budget/api";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createTRPCClient, httpBatchLink } from "@trpc/client";
import { createTRPCContext } from "@trpc/tanstack-react-query";
import { type ReactNode, useState } from "react";
import superjson from "superjson";

import { authClient } from "./auth-client";
import { getApiUrl } from "./env";

export const { TRPCProvider, useTRPC } = createTRPCContext<AppRouter>();

/** Same API as the web app (packages/api), over HTTP. The session cookie is sent as a header, not by the browser. */
export function TRPCReactProvider({ children }: { children: ReactNode }) {
  const [queryClient] = useState(
    () => new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: 1 } } }),
  );
  const [trpcClient] = useState(() =>
    createTRPCClient<AppRouter>({
      links: [
        httpBatchLink({
          url: `${getApiUrl()}/api/trpc`,
          transformer: superjson,
          async headers() {
            return { Cookie: await authClient.getCookie() };
          },
          // "omit": the Cookie header above is set by hand, and the platform's own cookie jar must not add to it.
          fetch: (input, init) => fetch(input, { ...init, credentials: "omit" }),
        }),
      ],
    }),
  );

  return (
    <QueryClientProvider client={queryClient}>
      <TRPCProvider trpcClient={trpcClient} queryClient={queryClient}>
        {children}
      </TRPCProvider>
    </QueryClientProvider>
  );
}
