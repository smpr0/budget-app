import { Suspense } from "react";

import { Brand } from "@/components/brand";
import { DemoBanner } from "@/components/demo/demo-banner";
import { AppSidebar } from "@/components/app-shell/app-sidebar";
import { MobileTabBar } from "@/components/app-shell/mobile-tab-bar";
import { UserMenu, UserMenuSkeleton } from "@/components/app-shell/user-menu";
import { ThemeToggle } from "@/components/theme-toggle";
import { Separator } from "@/components/ui/separator";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";

// The shell is static and prerendered; only session-dependent parts stream in.
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <SidebarProvider>
      {/* Suspense: the nav reads the path, which a dynamic route (like /join/<token>) only knows per request. */}
      <Suspense fallback={null}>
        <AppSidebar
          userMenu={
            <Suspense fallback={<UserMenuSkeleton />}>
              <UserMenu />
            </Suspense>
          }
        />
      </Suspense>
      <SidebarInset>
        <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-2 border-b bg-background/95 px-4 backdrop-blur">
          <SidebarTrigger className="-ml-1" />
          <Separator orientation="vertical" className="mr-2 h-4 data-vertical:self-center" />
          <Brand compact className="md:hidden" />
          <div className="ml-auto">
            <ThemeToggle />
          </div>
        </header>
        <Suspense fallback={null}>
          <DemoBanner />
        </Suspense>
        <div className="flex flex-1 flex-col gap-6 p-4 pb-24 md:p-6 md:pb-6">{children}</div>
      </SidebarInset>
      <Suspense fallback={null}>
        <MobileTabBar />
      </Suspense>
    </SidebarProvider>
  );
}
