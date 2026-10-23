import Image from "next/image";

import { BRAND } from "@/lib/brand";
import { cn } from "@/lib/utils";

export function Brand({ compact = false, className }: { compact?: boolean; className?: string }) {
  return (
    <span className={cn("inline-flex shrink-0 flex-col items-start gap-1 text-left", className)}>
      <Image src="/brand/fire-logo.png" alt={BRAND.name} width={1558} height={704}
        className={cn("w-auto group-data-[collapsible=icon]:hidden", compact ? "h-8" : "h-10")} />
      <Image src="/brand/fire-mark.png" alt={BRAND.name} width={584} height={704}
        className="hidden h-7 w-auto group-data-[collapsible=icon]:block" />
      {!compact && <span className="whitespace-nowrap text-[11px] leading-4 text-muted-foreground group-data-[collapsible=icon]:hidden">{BRAND.descriptor}</span>}
    </span>
  );
}
