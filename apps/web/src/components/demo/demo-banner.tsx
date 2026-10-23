import { FlaskConicalIcon } from "lucide-react";

import { getSession } from "@/lib/session";

import { DemoBannerActions } from "./demo-banner-actions";

/** A strip above every signed-in page for demo users; nothing for everyone else. Reads the session: render inside <Suspense>. */
export async function DemoBanner() {
  const session = await getSession();
  if (!session?.user.isAnonymous) return null;
  return (
    <div role="status" className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b bg-primary/5 px-4 py-2 text-sm">
      <p className="flex min-w-0 flex-1 basis-60 items-start gap-2">
        <FlaskConicalIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-primary" />
        <span>
          <span className="font-medium">You&rsquo;re exploring a demo with sample data.</span>{" "}
          <span className="text-muted-foreground">Change anything you like. It&rsquo;s deleted after 24 hours.</span>
        </span>
      </p>
      <DemoBannerActions />
    </div>
  );
}
