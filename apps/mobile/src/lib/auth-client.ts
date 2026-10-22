import { expoClient } from "@better-auth/expo/client";
import { createAuthClient } from "better-auth/react";

import { apiConfig } from "./env";
import { secureStorage } from "./storage";

/** The deep-link scheme of this app. Must match "scheme" in app.json and MOBILE_APP_SCHEME in packages/auth. */
export const APP_SCHEME = "budgetapp";

export const authClient = createAuthClient({
  // When the address is missing the app shows a setup screen and never talks to this placeholder.
  baseURL: apiConfig.ok ? apiConfig.url : "http://unset.invalid",
  plugins: [expoClient({ scheme: APP_SCHEME, storagePrefix: APP_SCHEME, storage: secureStorage })],
});
