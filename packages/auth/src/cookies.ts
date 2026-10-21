// Edge-safe helper for optimistic checks (Next.js proxy). It only checks that a
// session cookie exists; real validation happens server-side via getSession.
export { getSessionCookie } from "better-auth/cookies";
