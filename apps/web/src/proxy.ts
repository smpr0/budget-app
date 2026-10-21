import { getSessionCookie } from "@budget/auth/cookies";
import { type NextRequest, NextResponse } from "next/server";

const AUTH_PAGES = ["/sign-in", "/sign-up"];

/**
 * Optimistic redirects based on cookie presence only. Real authorization
 * happens server-side (requireUser / protectedProcedure).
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

  if (hasSession && isAuthPage) {
    return NextResponse.redirect(new URL("/dashboard", request.url));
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
    "/settings/:path*",
  ],
};
