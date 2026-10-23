import { formatCents, UTILIZATION_BAND_LABELS, type Utilization, type UtilizationBand } from "@budget/core";

import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

const BAND_BAR: Record<UtilizationBand, string> = {
  good: "bg-emerald-600 dark:bg-emerald-500",
  watch: "bg-amber-500",
  high: "bg-red-600 dark:bg-red-500",
};

const BAND_HINT: Record<UtilizationBand, string> = {
  good: "under 30%",
  watch: "30 to 50%",
  high: "over 50%",
};

/** A bar of how much of the limit is used, with the percent and a word for the band so colour isn't the only cue. */
export function UtilizationBar({ utilization, className }: { utilization: Utilization; className?: string }) {
  const { percent, band, owedCents, limitCents } = utilization;
  return (
    <div className={cn("flex min-w-0 items-center gap-2", className)}>
      <div
        role="meter"
        aria-label="Credit utilization"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.min(percent, 100)}
        aria-valuetext={`${percent}% used, ${UTILIZATION_BAND_LABELS[band]}: ${formatCents(owedCents)} of ${formatCents(limitCents)}`}
        className="h-2 w-32 shrink-0 overflow-hidden rounded-full bg-muted sm:w-40"
      >
        <div className={cn("h-full rounded-full", BAND_BAR[band])} style={{ width: `${Math.min(percent, 100)}%` }} />
      </div>
      <span className="text-xs whitespace-nowrap tabular-nums">
        {percent}% · {UTILIZATION_BAND_LABELS[band]}
      </span>
    </div>
  );
}

export function UtilizationLegend() {
  return (
    <p className="text-xs text-muted-foreground">
      Good is {BAND_HINT.good}, watch is {BAND_HINT.watch}, high is {BAND_HINT.high} of the limit used.
    </p>
  );
}

export function UtilizationBadge({ band }: { band: UtilizationBand }) {
  return <Badge variant={band === "high" ? "destructive" : "secondary"}>{UTILIZATION_BAND_LABELS[band]}</Badge>;
}
