export type ApiConfig = { ok: true; url: string } | { ok: false; error: string };

/**
 * Validates the address of the web app that hosts the API (for example `http://192.168.0.28:3000`) and removes
 * trailing slashes. Returns a message instead of throwing, so the app can show a setup screen.
 */
export function parseApiUrl(value: string | undefined): ApiConfig {
  const raw = value?.trim();
  if (!raw) return { ok: false, error: "EXPO_PUBLIC_API_URL is not set." };
  if (!/^https?:\/\/[^\s/?#]+/i.test(raw)) {
    return { ok: false, error: `EXPO_PUBLIC_API_URL ("${raw}") must start with http:// or https:// and include a host.` };
  }
  return { ok: true, url: raw.replace(/\/+$/, "") };
}

// Expo replaces this exact expression with the value from apps/mobile/.env.local when it bundles the app. These
// variables are public by design: never put a secret in an EXPO_PUBLIC_ variable.
export const apiConfig = parseApiUrl(process.env.EXPO_PUBLIC_API_URL);

/** The API address. Only call this after checking `apiConfig.ok`. */
export function getApiUrl(): string {
  if (!apiConfig.ok) throw new Error(apiConfig.error);
  return apiConfig.url;
}
