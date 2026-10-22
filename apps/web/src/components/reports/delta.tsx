import { formatCents } from "@budget/core";
import { TrendingDownIcon, TrendingUpIcon } from "lucide-react";

import { cn } from "@/lib/utils";

/**
 * A signed change against a named period. Up is good here, so up is green and down is red, and an arrow icon plus
 * the sign mean color never carries the direction alone.
 */
export function Delta({ cents, since }: { cents: number; since: string }) {
  const Icon = cents < 0 ? TrendingDownIcon : TrendingUpIcon;
  return (
    <p
      className={cn(
        "flex flex-wrap items-center gap-x-1 text-xs",
        cents > 0 && "text-emerald-700 dark:text-emerald-400",
        cents < 0 && "text-destructive",
        cents === 0 && "text-muted-foreground",
      )}
    >
      <Icon aria-hidden className="size-3.5 shrink-0" />
      <span className="tabular-nums">
        {cents > 0 ? "+" : ""}
        {formatCents(cents)}
      </span>
      <span className="text-muted-foreground">since {since}</span>
    </p>
  );
}
