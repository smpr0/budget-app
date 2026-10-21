import { createAuthClient } from "better-auth/react";

// Same-origin by default on web. The Expo app will pass its API base URL.
export function createClient(baseURL?: string) {
  return createAuthClient({ baseURL });
}

export const authClient = createClient();
