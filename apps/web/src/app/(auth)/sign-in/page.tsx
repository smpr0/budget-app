import { isDemoEnabled } from "@budget/auth";
import type { Metadata } from "next";
import { Suspense } from "react";

import { AuthForm } from "@/components/auth/auth-form";
import { DemoButton } from "@/components/demo/demo-button";

export const metadata: Metadata = { title: "Sign in" };

export default function SignInPage() {
  return (
    <>
      <Suspense>
        <AuthForm mode="sign-in" />
      </Suspense>
      {isDemoEnabled() && (
        <p className="mt-4 flex flex-wrap items-center justify-center gap-1 text-sm text-muted-foreground">
          Just looking?
          <DemoButton variant="link" size="sm" className="h-auto p-0">
            Try the demo
          </DemoButton>
        </p>
      )}
    </>
  );
}
