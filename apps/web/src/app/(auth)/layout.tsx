import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { Brand } from "@/components/brand";
import { getSession } from "@/lib/session";

/**
 * Someone who is really signed in doesn't need the sign-in pages. The proxy can't tell (it only sees that a cookie
 * exists, and a stale cookie must not trap a person away from /sign-in), so the real check is here.
 */
async function RedirectIfSignedIn() {
  // A demo user may still sign in or sign up: that replaces the demo.
  const session = await getSession();
  if (session && !session.user.isAnonymous) redirect("/dashboard");
  return null;
}

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 px-4 py-10">
      <Suspense>
        <RedirectIfSignedIn />
      </Suspense>
      <Link href="/" className="text-xl font-semibold tracking-tight">
        <Brand />
      </Link>
      <div className="w-full max-w-sm">{children}</div>
    </main>
  );
}
