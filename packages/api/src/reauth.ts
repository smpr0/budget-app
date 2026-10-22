import { auth } from "@budget/auth";
import { normalizeTotpCode } from "@budget/validators";
import { TRPCError } from "@trpc/server";

/**
 * Checks that the person at the keyboard knows the password (and, with two-factor on, has a current authenticator
 * code) before something sensitive: downloading all their data, deleting the account. It throws when they don't.
 * It lives on the tRPC context so tests can swap it for a fake, like the Plaid gateway.
 */
export type Reauth = (proof: { password: string; code?: string }) => Promise<void>;

const WRONG = (message: string) => new TRPCError({ code: "FORBIDDEN", message });

/** The real check, tied to this request's session cookie, through Better Auth. */
export function createReauth(headers: Headers, user: { twoFactorEnabled?: boolean | null }): Reauth {
  return async ({ password, code }) => {
    try {
      await auth.api.verifyPassword({ headers, body: { password } });
    } catch {
      throw WRONG("That password isn't right.");
    }
    if (user.twoFactorEnabled) {
      const digits = code ? normalizeTotpCode(code) : null;
      if (!digits) throw WRONG("Enter the 6-digit code from your authenticator app.");
      try {
        await auth.api.verifyTOTP({ headers, body: { code: digits } });
      } catch {
        throw WRONG("That code isn't right.");
      }
    }
  };
}
