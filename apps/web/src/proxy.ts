import { getSessionCookie } from "@budget/auth/cookies";
import { type NextRequest, NextResponse } from "next/server";

const AUTH_PAGES = ["/sign-in", "/sign-up"];

/**
 * Optimistic redirect based on cookie presence only: no cookie, no app pages. Real authorization happens
 * server-side (requireUser / protectedProcedure). The sign-in pages are never redirected away from here: a cookie can
 * outlive its session (the session was revoked, or the database was reset), and bouncing that person to the app
 * would send them straight back to sign-in, in a loop. The (auth) layout does the real "already signed in" check.
 */
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const hasSession = Boolean(getSessionCookie(request));
  const isAuthPage = AUTH_PAGES.includes(pathname);

  if (!hasSession && !isAuthPage) {
    const url = new URL("/sign-in", request.url);
    url.searchParams.set("next", pathname + search);
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/sign-in",
    "/sign-up",
    "/dashboard/:path*",
    "/accounts/:path*",
    "/transactions/:path*",
    "/budget/:path*",
    "/reports/:path*",
    "/cash-flow/:path*",
    "/recurring/:path*",
    "/goals/:path*",
    "/forecasting/:path*",
    "/settings/:path*",
    "/join/:path*",
  ],
};
