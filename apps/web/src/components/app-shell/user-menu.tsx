import { Skeleton } from "@/components/ui/skeleton";
import { requireUser } from "@/lib/session";

import { NavUser } from "./nav-user";

/** Reads the session, so render it inside <Suspense fallback={<UserMenuSkeleton />}>. */
export async function UserMenu() {
  const user = await requireUser();
  return <NavUser name={user.name} email={user.email} image={user.image} isDemo={user.isAnonymous === true} />;
}

// Fixed sizes: random widths (like SidebarMenuSkeleton) break prerendering.
export function UserMenuSkeleton() {
  return (
    <div className="flex h-12 items-center gap-2 p-2">
      <Skeleton className="size-8 shrink-0 rounded-lg" />
      <div className="flex flex-1 flex-col gap-1.5 group-data-[collapsible=icon]:hidden">
        <Skeleton className="h-3 w-24" />
        <Skeleton className="h-3 w-32" />
      </div>
    </div>
  );
}
