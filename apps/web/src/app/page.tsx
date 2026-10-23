import { ArrowRightIcon } from "lucide-react";
import Link from "next/link";

import { Brand } from "@/components/brand";
import { buttonVariants } from "@/components/ui/button";
import { BRAND } from "@/lib/brand";

export default function Home() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-7 px-5 py-16 text-center">
      <Brand />
      <p className="rounded-full border border-primary/20 bg-primary/5 px-4 py-1.5 text-sm font-medium text-primary">
        Everyday decisions. Lasting independence.
      </p>
      <h1 className="max-w-2xl text-5xl font-semibold tracking-tight sm:text-7xl">{BRAND.tagline}</h1>
      <p className="max-w-lg text-lg leading-relaxed text-muted-foreground">{BRAND.description}</p>
      <div className="flex w-full max-w-xs flex-col gap-3 sm:max-w-none sm:flex-row sm:justify-center">
        <Link href="/sign-up" className={buttonVariants({ size: "lg" })}>
          Get started <ArrowRightIcon aria-hidden />
        </Link>
        <Link href="/sign-in" className={buttonVariants({ size: "lg", variant: "outline" })}>Sign in</Link>
      </div>
      <p className="text-sm text-muted-foreground">Your accounts, budgets, and goals. One purposeful plan.</p>
    </main>
  );
}
