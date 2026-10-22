import { MIN_PASSWORD_LENGTH } from "@budget/validators";

export type AuthMode = "sign-in" | "sign-up";

// The length the server requires for a new password: one shared constant (see packages/validators).
export { MIN_PASSWORD_LENGTH };

/** Checks the form before it is sent. Returns a message for the first problem, or null when it looks fine. */
export function validateCredentials(input: { mode: AuthMode; name: string; email: string; password: string }): string | null {
  if (input.mode === "sign-up" && input.name.trim() === "") return "Enter your name.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim())) return "Enter a valid email address.";
  if (input.password === "") return "Enter your password.";
  if (input.mode === "sign-up" && input.password.length < MIN_PASSWORD_LENGTH) {
    return `Use at least ${MIN_PASSWORD_LENGTH} characters for your password.`;
  }
  return null;
}
