import { anonymousClient, twoFactorClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";

// Same-origin by default on web. The Expo app builds its own client with its API base URL.
export function createClient(baseURL?: string) {
  // No automatic redirect for two-factor: the sign-in form checks the result and decides where to go.
  return createAuthClient({ baseURL, plugins: [twoFactorClient(), anonymousClient()] });
}

export const authClient = createClient();
