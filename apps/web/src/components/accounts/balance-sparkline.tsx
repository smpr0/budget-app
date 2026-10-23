import { describeTrend, formatCents, sparklinePoints, type TrendPoint } from "@budget/core";

const WIDTH = 88;
const HEIGHT = 28;

/**
 * A small line of an account's balance over the last 12 weeks. The text equivalent (start, end, low, high) is the
 * image's label and its tooltip; the group header shows the exact 1 month change.
 */
export function BalanceSparkline({ points }: { points: readonly TrendPoint[] }) {
  const description = describeTrend(points, formatCents);
  return (
    <svg
      role="img"
      aria-label={description}
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      width={WIDTH}
      height={HEIGHT}
      className="shrink-0 overflow-visible"
    >
      <title>{description}</title>
      <polyline
        points={sparklinePoints(
          points.map((point) => point.cents),
          WIDTH,
          HEIGHT,
        )}
        fill="none"
        className="stroke-viz-networth"
        strokeWidth={1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
