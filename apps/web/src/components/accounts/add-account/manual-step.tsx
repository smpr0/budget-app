"use client";

import { MANUAL_ACCOUNT_KINDS, type ManualAccountKind, type ManualAccountKindKey } from "@budget/core";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  BanknoteIcon,
  CarIcon,
  CreditCardIcon,
  FileTextIcon,
  GemIcon,
  HomeIcon,
  TrendingUpIcon,
} from "lucide-react";
import type { ComponentType } from "react";

const ICONS: Record<ManualAccountKindKey, ComponentType<{ className?: string }>> = {
  cash: BanknoteIcon,
  investments: TrendingUpIcon,
  real_estate: HomeIcon,
  vehicles: CarIcon,
  valuables: GemIcon,
  other_assets: ArrowUpIcon,
  credit_card: CreditCardIcon,
  mortgage: HomeIcon,
  loans: FileTextIcon,
  other_liabilities: ArrowDownIcon,
};

function Section({ title, kinds, onPick }: { title: string; kinds: readonly ManualAccountKind[]; onPick: (kind: ManualAccountKind) => void }) {
  return (
    <section aria-label={title} className="flex flex-col">
      <h3 className="bg-muted/60 px-3 py-2 text-xs font-medium text-muted-foreground">{title}</h3>
      <ul className="flex flex-col divide-y">
        {kinds.map((kind) => {
          const Icon = ICONS[kind.key];
          return (
            <li key={kind.key}>
              <button
                type="button"
                onClick={() => onPick(kind)}
                className="flex w-full items-center gap-3 px-3 py-3 text-left text-sm font-medium hover:bg-muted/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
              >
                <Icon className="size-4 text-muted-foreground" aria-hidden />
                {kind.label}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** "Add manual account": every kind of account you can type in by hand, assets first, then liabilities. */
export function ManualStep({ onPick, only }: { onPick: (kind: ManualAccountKind) => void; only?: readonly ManualAccountKindKey[] }) {
  const kinds = only ? MANUAL_ACCOUNT_KINDS.filter((kind) => only.includes(kind.key)) : MANUAL_ACCOUNT_KINDS;
  const assets = kinds.filter((kind) => kind.side === "asset");
  const liabilities = kinds.filter((kind) => kind.side === "liability");
  return (
    <div className="flex flex-col overflow-hidden rounded-lg border">
      {assets.length > 0 && <Section title="Asset" kinds={assets} onPick={onPick} />}
      {liabilities.length > 0 && <Section title="Liability" kinds={liabilities} onPick={onPick} />}
    </div>
  );
}
