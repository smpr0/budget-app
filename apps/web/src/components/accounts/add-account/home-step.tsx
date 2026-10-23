"use client";

import {
  ArrowRightIcon,
  BanknoteIcon,
  CarIcon,
  CreditCardIcon,
  FileUpIcon,
  GemIcon,
  HomeIcon,
  LandmarkIcon,
  PieChartIcon,
  SearchIcon,
  TrendingUpIcon,
} from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

function IconCluster({ icons }: { icons: ReactNode[] }) {
  return (
    <span className="flex -space-x-2" aria-hidden>
      {icons.map((icon, index) => (
        <span key={index} className="flex size-8 items-center justify-center rounded-full border-2 border-card bg-muted text-muted-foreground">
          {icon}
        </span>
      ))}
    </span>
  );
}

const tileClass =
  "flex w-full items-center gap-3 rounded-xl border bg-card p-4 text-left transition-colors hover:bg-muted/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-60";

function Tile({
  title,
  subtitle,
  icons,
  badge,
  disabled,
  onClick,
}: {
  title: string;
  subtitle?: string;
  icons: ReactNode[];
  badge?: string;
  disabled?: boolean;
  onClick?: () => void;
}) {
  return (
    <button type="button" className={tileClass} disabled={disabled} onClick={onClick}>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex items-center gap-2 font-medium">
          {title}
          {badge && <span className="rounded-md bg-primary px-1.5 py-0.5 text-xs font-semibold text-primary-foreground">{badge}</span>}
        </span>
        {subtitle && <span className="text-sm text-muted-foreground">{subtitle}</span>}
      </span>
      <IconCluster icons={icons} />
      <ArrowRightIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
    </button>
  );
}

const added = (count: number) => `${count} added`;

export type HomeStepProps = {
  /** False when the server has no Plaid keys: bank tiles are replaced by a note. */
  bankConfigured: boolean;
  /** A demo user can't connect banks: no bank tiles and no "not set up" note. */
  demo?: boolean;
  connecting: boolean;
  counts: { banking: number; investmentsLoans: number; more: number; equity: number };
  onConnect: () => void;
  onMore: () => void;
  /** Opens the company equity form; the tile is hidden without it. */
  onEquity?: () => void;
  onManual: () => void;
};

/** The first screen of Add account: connect a bank, or add something yourself. */
export function HomeStep({ bankConfigured, demo = false, connecting, counts, onConnect, onMore, onEquity, onManual }: HomeStepProps) {
  return (
    <div className="flex flex-col gap-3">
      {demo ? null : bankConfigured ? (
        <>
          <button
            type="button"
            onClick={onConnect}
            disabled={connecting}
            className={cn(
              "flex h-10 w-full items-center gap-2 rounded-lg border bg-transparent px-3 text-left text-sm text-muted-foreground",
              "hover:bg-muted/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-60",
            )}
          >
            <SearchIcon className="size-4" aria-hidden />
            {connecting ? "Connecting…" : "Search 13,000 institutions…"}
          </button>
          <Tile
            title="Banks & credit cards"
            subtitle={added(counts.banking)}
            icons={[<LandmarkIcon key="b" className="size-4" />, <CreditCardIcon key="c" className="size-4" />]}
            disabled={connecting}
            onClick={onConnect}
          />
          <Tile
            title="Investments & loans"
            subtitle={added(counts.investmentsLoans)}
            icons={[<TrendingUpIcon key="i" className="size-4" />, <HomeIcon key="l" className="size-4" />]}
            disabled={connecting}
            onClick={onConnect}
          />
        </>
      ) : (
        <p className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground">
          Bank connections aren&apos;t set up on this server. You can still add accounts by hand below.
        </p>
      )}
      <Tile
        title="Real estate, crypto, and more"
        subtitle={added(counts.more)}
        icons={[<HomeIcon key="h" className="size-4" />, <CarIcon key="v" className="size-4" />, <GemIcon key="g" className="size-4" />]}
        onClick={onMore}
      />
      {onEquity && (
        <Tile
          title="Company equity"
          badge="New"
          subtitle={added(counts.equity)}
          icons={[<PieChartIcon key="p" className="size-4" />]}
          onClick={onEquity}
        />
      )}
      <Link
        href="/transactions/import"
        className={cn(tileClass, "no-underline")}
      >
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="font-medium">Import transactions</span>
          <span className="text-sm text-muted-foreground">From a CSV file</span>
        </span>
        <IconCluster icons={[<FileUpIcon key="f" className="size-4" />]} />
        <ArrowRightIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      </Link>
      <div className="flex justify-center pt-2">
        <Button variant="outline" onClick={onManual}>
          <BanknoteIcon data-icon="inline-start" />
          Add manual account
        </Button>
      </div>
    </div>
  );
}
