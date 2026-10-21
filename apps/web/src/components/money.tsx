import { type Cents, formatCents } from "@budget/core";

import { cn } from "@/lib/utils";

/** Currency text with tabular digits. `signed` colors income green and spending default. */
export function Money({
  cents,
  signed,
  className,
}: {
  cents: Cents;
  signed?: boolean;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "tabular-nums",
        signed && cents > 0 && "text-emerald-600 dark:text-emerald-400",
        className,
      )}
    >
      {signed && cents > 0 ? "+" : ""}
      {formatCents(cents)}
    </span>
  );
}
