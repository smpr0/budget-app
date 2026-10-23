"use client";

import { type FlowGroupBy, type FlowItem, formatCents, formatPercent, treemapLayout } from "@budget/core";
import Link from "next/link";
import { useCallback, useMemo, useState } from "react";

import { drillHref } from "./drill-links";
import { catColor } from "./report-controls";

/**
 * Proportional rectangles: each item's area is its share of the total. Every tile carries its name, amount and share as
 * text, and is a link to the item's page. Items with a net of zero or less are left out (a refund has no area).
 */
export function TreemapBreakdown({ items, by }: { items: readonly FlowItem[]; by: FlowGroupBy }) {
  const [width, setWidth] = useState(0);
  const measure = useCallback((node: HTMLElement | null) => {
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry?.contentRect.width ?? 0)));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const height = width > 0 ? Math.round(Math.min(420, Math.max(260, width * 0.6))) : 320;
  const positive = useMemo(() => items.filter((item) => item.cents > 0), [items]);
  const tiles = useMemo(() => (width > 0 ? treemapLayout(positive.map((item) => ({ key: item.key || "none", cents: item.cents })), width, height) : []), [positive, width, height]);
  const byKey = new Map(positive.map((item, i) => [item.key || "none", { item, i }]));

  if (positive.length === 0) return <p className="rounded-lg border border-dashed py-8 text-center text-sm text-muted-foreground">Nothing in this range.</p>;

  return (
    <div ref={measure} className="w-full">
      <div role="list" aria-label="Treemap. Each tile is one item; its area is its share of the total." className="relative w-full overflow-hidden rounded-lg" style={{ height }}>
        {tiles.map((tile) => {
          const entry = byKey.get(tile.key)!;
          const roomy = tile.w > 70 && tile.h > 44;
          return (
            <Link
              key={tile.key}
              role="listitem"
              href={drillHref(by, entry.item.key)}
              title={`${entry.item.name}: ${formatCents(entry.item.cents)} (${formatPercent(entry.item.share)})`}
              className="absolute overflow-hidden border-2 border-card p-1.5 text-xs outline-none focus-visible:z-10 focus-visible:ring-3 focus-visible:ring-ring"
              style={{ left: tile.x, top: tile.y, width: tile.w, height: tile.h, background: catColor(entry.i) }}
            >
              {roomy && (
                <span className="inline-flex max-w-full flex-col rounded bg-card/90 px-1.5 py-0.5 text-foreground">
                  <span className="truncate font-medium">{entry.item.name}</span>
                  <span className="truncate tabular-nums text-muted-foreground">
                    {formatCents(entry.item.cents)} ({formatPercent(entry.item.share)})
                  </span>
                </span>
              )}
            </Link>
          );
        })}
      </div>
      <p className="mt-2 text-xs text-muted-foreground">Small tiles show their name and amount on hover; the Breakdown view lists every value.</p>
    </div>
  );
}
