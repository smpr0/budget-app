"use client";

import { type SankeyData, type SankeyNode, type SankeyNodeKind, formatCents, formatPercent } from "@budget/core";
import Link from "next/link";
import { type RefObject, useCallback, useMemo, useState } from "react";

import { DataTable } from "@/components/reports/chart-parts";

const NODE_W = 12;
const GAP = 10;
const ROW_H = 34;
const PAD_Y = 18;
const MIN_WIDTH = 320;

const FILL: Record<SankeyNodeKind, string> = {
  income: "var(--viz-income)",
  "other-income": "var(--viz-income)",
  expense: "var(--viz-spending)",
  "other-expense": "var(--viz-spending)",
  center: "var(--viz-muted)",
  savings: "var(--viz-networth)",
  deficit: "var(--viz-spending)",
};

const KIND_LABEL: Record<SankeyNodeKind, string> = {
  income: "Income",
  "other-income": "Income",
  expense: "Expense",
  "other-expense": "Expense",
  center: "Total",
  savings: "Savings",
  deficit: "Shortfall",
};

type Placed = SankeyNode & { x: number; y: number; h: number; labelY: number };

/** Positions the nodes in three columns, tallest side sets the scale, and nudges labels apart so none overlap. */
function layout(data: SankeyData, width: number) {
  const columns: SankeyNode[][] = [[], [], []];
  for (const node of data.nodes) columns[node.column].push(node);
  const rows = Math.max(columns[0].length, columns[2].length, 1);
  const inner = Math.max(300, rows * ROW_H);
  const height = inner + PAD_Y * 2;
  const scale = Math.min(...columns.filter((c) => c.length > 0).map((c) => (inner - GAP * (c.length - 1)) / data.totalCents));

  const xs = [0, (width - NODE_W) / 2, width - NODE_W];
  const placed = new Map<string, Placed>();
  columns.forEach((column, index) => {
    const used = column.reduce((sum, n) => sum + n.cents * scale, 0) + GAP * Math.max(0, column.length - 1);
    let y = PAD_Y + (inner - used) / 2;
    const labelYs: number[] = [];
    for (const node of column) {
      const h = node.cents * scale;
      const labelY = Math.max(y + h / 2 - ROW_H / 2, (labelYs.at(-1) ?? -Infinity) + ROW_H);
      labelYs.push(labelY);
      placed.set(node.id, { ...node, x: xs[index]!, y, h, labelY });
      y += h + GAP;
    }
    // If pushing labels down ran past the bottom, pull them back up.
    const nodesInColumn = column.map((n) => placed.get(n.id)!);
    let limit = height - ROW_H;
    for (let i = nodesInColumn.length - 1; i >= 0; i--) {
      const node = nodesInColumn[i]!;
      node.labelY = Math.min(node.labelY, limit);
      limit = node.labelY - ROW_H;
    }
  });

  const outOffset = new Map<string, number>();
  const inOffset = new Map<string, number>();
  const links = data.links.map((link) => {
    const source = placed.get(link.source)!;
    const target = placed.get(link.target)!;
    const w = link.cents * scale;
    const sy = source.y + (outOffset.get(source.id) ?? 0) + w / 2;
    const ty = target.y + (inOffset.get(target.id) ?? 0) + w / 2;
    outOffset.set(source.id, (outOffset.get(source.id) ?? 0) + w);
    inOffset.set(target.id, (inOffset.get(target.id) ?? 0) + w);
    const sx = source.x + NODE_W;
    const mid = (sx + target.x) / 2;
    return { key: `${link.source}>${link.target}`, d: `M${sx},${sy} C${mid},${sy} ${mid},${ty} ${target.x},${ty}`, w, color: target.kind === "center" ? FILL[source.kind] : FILL[target.kind] };
  });

  return { nodes: [...placed.values()], links, height };
}

const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, Math.max(1, max - 1))}â€¦` : text);

/**
 * Income sources flow into one middle node, which flows out to expense items and savings. A shortfall (spending more
 * than earned) is a striped source on the left. The drawing scales to its card and scrolls inside it when very narrow.
 */
export function SankeyChart({
  data,
  title,
  svgRef,
  hrefFor,
}: {
  data: SankeyData;
  title: string;
  svgRef: RefObject<SVGSVGElement | null>;
  /** Where clicking a node goes (its category, group or merchant page); nodes without a page are not links. */
  hrefFor?: (node: SankeyNode) => string | null;
}) {
  const [measured, setMeasured] = useState(0);
  const observe = useCallback((node: HTMLElement | null) => {
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => setMeasured(Math.floor(entry?.contentRect.width ?? 0)));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const width = Math.max(MIN_WIDTH, measured || 600);
  const { nodes, links, height } = useMemo(() => layout(data, width), [data, width]);
  const maxChars = Math.max(8, Math.floor((width / 2 - 40) / 6.6));

  return (
    <div ref={observe} className="overflow-x-auto">
      <svg
        ref={svgRef}
        role="img"
        aria-labelledby="sankey-title sankey-desc"
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        fontFamily="system-ui, sans-serif"
        fontSize={12}
      >
        <title id="sankey-title">{title}</title>
        <desc id="sankey-desc">
          {`Total ${formatCents(data.totalCents)}. ` + nodes.filter((n) => n.kind !== "center").map((n) => `${n.name} ${formatCents(n.cents)}`).join(", ") + ". The table view lists every value."}
        </desc>
        <defs>
          <pattern id="sankey-stripes" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="6" height="6" fill="var(--viz-spending)" />
            <rect width="3" height="6" fill="var(--card)" fillOpacity="0.55" />
          </pattern>
        </defs>
        <rect width={width} height={height} fill="var(--card)" />
        {links.map((link) => (
          <path key={link.key} d={link.d} fill="none" stroke={link.color} strokeOpacity={0.3} strokeWidth={Math.max(link.w, 0.5)} />
        ))}
        {nodes.map((node) => {
          const href = hrefFor?.(node) ?? null;
          const drawing = (
          <g key={node.id}>
            <rect x={node.x} y={node.y} width={NODE_W} height={Math.max(node.h, 1.5)} rx={2} fill={node.kind === "deficit" ? "url(#sankey-stripes)" : FILL[node.kind]} />
            <text
              x={node.column === 0 ? node.x + NODE_W + 6 : node.column === 2 ? node.x - 6 : node.x + NODE_W / 2}
              y={node.column === 1 ? node.y - 6 : node.labelY + 12}
              textAnchor={node.column === 0 ? "start" : node.column === 2 ? "end" : "middle"}
              fill="var(--foreground)"
              stroke="var(--card)"
              strokeWidth={3}
              paintOrder="stroke"
            >
              <tspan fontWeight={600}>{clip(node.name, maxChars)}</tspan>
              {node.column !== 1 && (
                <tspan x={node.column === 0 ? node.x + NODE_W + 6 : node.x - 6} dy={14} fill="var(--muted-foreground)">
                  {`${formatCents(node.cents)} (${formatPercent(node.share)})`}
                </tspan>
              )}
            </text>
          </g>
          );
          return href ? (
            <Link key={node.id} href={href} aria-label={`${node.name}: ${formatCents(node.cents)}. Open details`} className="cursor-pointer outline-none focus-visible:[&_rect]:stroke-foreground">
              {drawing}
            </Link>
          ) : (
            drawing
          );
        })}
      </svg>
    </div>
  );
}

export function SankeyTable({ data }: { data: SankeyData }) {
  return (
    <DataTable
      caption="Every income source, expense and the savings or shortfall for the period, with its amount and share of the total"
      columns={[{ header: "Type" }, { header: "Name" }, { header: "Amount", numeric: true }, { header: "Share", numeric: true }]}
      rows={data.nodes.map((node) => [KIND_LABEL[node.kind], node.name, formatCents(node.cents), formatPercent(node.share)])}
    />
  );
}

/** Draws the svg onto a canvas and saves it as a PNG. Colour variables are replaced by their current values first. */
export async function downloadSvgAsPng(svg: SVGSVGElement, filename: string): Promise<void> {
  const style = getComputedStyle(document.documentElement);
  const source = new XMLSerializer()
    .serializeToString(svg)
    .replace(/var\((--[\w-]+)\)/g, (_, name: string) => style.getPropertyValue(name).trim() || "#888");
  const withNamespace = source.includes("xmlns=") ? source : source.replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"');
  const url = URL.createObjectURL(new Blob([withNamespace], { type: "image/svg+xml;charset=utf-8" }));
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error("Couldn't draw the image"));
      image.src = url;
    });
    const scale = 2;
    const canvas = document.createElement("canvas");
    canvas.width = svg.clientWidth * scale;
    canvas.height = svg.clientHeight * scale;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("No canvas");
    context.fillStyle = style.getPropertyValue("--card").trim() || "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.scale(scale, scale);
    context.drawImage(image, 0, 0, svg.clientWidth, svg.clientHeight);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!blob) throw new Error("Couldn't make the image");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  } finally {
    URL.revokeObjectURL(url);
  }
}
