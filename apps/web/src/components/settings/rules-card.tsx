"use client";

import { formatCents, parseAmountToCents, type RuleDirection, type RuleMatchType } from "@budget/core";
import type { RouterOutputs } from "@budget/api";
import { ruleInput } from "@budget/validators";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ArrowDownIcon, ArrowUpIcon, Trash2Icon, WandSparklesIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useRefreshData } from "@/lib/use-refresh-data";
import { useTRPC } from "@/trpc/react";

type Rule = RouterOutputs["rule"]["list"][number];

const MATCH_ITEMS: { value: RuleMatchType; label: string }[] = [
  { value: "contains", label: "contains" },
  { value: "startsWith", label: "starts with" },
  { value: "equals", label: "is exactly" },
];
const ANY = "any";
const DIRECTION_ITEMS = [
  { value: ANY, label: "Money in or out" },
  { value: "expense", label: "Money out only" },
  { value: "income", label: "Money in only" },
];

function describe(rule: Rule) {
  const match = MATCH_ITEMS.find((item) => item.value === rule.merchantMatch)?.label;
  const extras = [
    rule.direction === "expense" ? "money out" : rule.direction === "income" ? "money in" : null,
    rule.minAmountCents !== null ? `≥ ${formatCents(rule.minAmountCents)}` : null,
    rule.maxAmountCents !== null ? `≤ ${formatCents(rule.maxAmountCents)}` : null,
  ].filter(Boolean);
  return { title: `Merchant ${match} "${rule.merchantValue}"`, extras: extras.join(" · ") };
}

export function RulesCard() {
  const trpc = useTRPC();
  const refresh = useRefreshData();
  const rules = useQuery(trpc.rule.list.queryOptions());
  const categories = useQuery(trpc.category.list.queryOptions());

  const [match, setMatch] = useState<RuleMatchType>("contains");
  const [categoryId, setCategoryId] = useState("");
  const [direction, setDirection] = useState(ANY);
  const [error, setError] = useState<string | null>(null);

  const categoryItems = (categories.data ?? []).flatMap((group) =>
    group.categories.map((category) => ({ value: category.id, label: category.name })),
  );

  const create = useMutation(
    trpc.rule.create.mutationOptions({
      onSuccess: () => {
        refresh();
        toast.success("Rule added. New transactions will use it.");
      },
      onError: (e) => setError(e.message),
    }),
  );
  const remove = useMutation(
    trpc.rule.delete.mutationOptions({
      onSuccess: refresh,
      onError: (e) => toast.error(e.message),
    }),
  );
  const reorder = useMutation(
    trpc.rule.reorder.mutationOptions({
      onSuccess: refresh,
      onError: (e) => toast.error(e.message),
    }),
  );
  const apply = useMutation(
    trpc.rule.applyToUncategorized.mutationOptions({
      onSuccess: ({ count }) => {
        refresh();
        toast.success(count === 0 ? "No uncategorized transactions matched" : `Categorized ${count} transaction${count === 1 ? "" : "s"}`);
      },
      onError: (e) => toast.error(e.message),
    }),
  );

  function move(index: number, by: -1 | 1) {
    const ids = (rules.data ?? []).map((rule) => rule.id);
    const target = index + by;
    if (target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target]!, ids[index]!];
    reorder.mutate({ ids });
  }

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const form = event.currentTarget;
    const data = new FormData(form);
    const min = String(data.get("min") ?? "").trim();
    const max = String(data.get("max") ?? "").trim();
    const minCents = min ? parseAmountToCents(min) : null;
    const maxCents = max ? parseAmountToCents(max) : null;
    if ((min && minCents === null) || (max && maxCents === null)) {
      setError("Enter amounts like 25 or 25.50");
      return;
    }
    const parsed = ruleInput.safeParse({
      merchantMatch: match,
      merchantValue: data.get("value"),
      direction: direction === ANY ? null : (direction as RuleDirection),
      minAmountCents: minCents === null ? null : Math.abs(minCents),
      maxAmountCents: maxCents === null ? null : Math.abs(maxCents),
      categoryId: categoryId || categoryItems[0]?.value,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check the form and try again");
      return;
    }
    create.mutate(parsed.data, { onSuccess: () => form.reset() });
  }

  const selectedCategory = categoryId || categoryItems[0]?.value || "";

  return (
    <Card>
      <CardHeader>
        <CardTitle>Rules</CardTitle>
        <CardDescription>
          Automatically categorize new and imported transactions. Rules run top to bottom and the first match wins. They only fill in
          a missing category; they never change one you chose.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        {rules.isPending ? (
          <Skeleton className="h-24" />
        ) : rules.isError ? (
          <p className="text-sm text-destructive">Couldn&apos;t load rules.</p>
        ) : rules.data.length === 0 ? (
          <p className="text-sm text-muted-foreground">No rules yet. Add one below, for example: merchant contains &quot;uber&quot;.</p>
        ) : (
          <>
            <ol className="flex flex-col divide-y">
              {rules.data.map((rule, index) => {
                const { title, extras } = describe(rule);
                return (
                  <li key={rule.id} className="flex items-center gap-2 py-2">
                    <div className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-sm font-medium">
                        {title} <span className="text-muted-foreground">→</span> {rule.categoryName}
                      </span>
                      {extras && <span className="text-xs text-muted-foreground">{extras}</span>}
                    </div>
                    <Button variant="ghost" size="icon" aria-label="Move up" disabled={index === 0 || reorder.isPending} onClick={() => move(index, -1)}>
                      <ArrowUpIcon />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label="Move down"
                      disabled={index === rules.data.length - 1 || reorder.isPending}
                      onClick={() => move(index, 1)}
                    >
                      <ArrowDownIcon />
                    </Button>
                    <Button variant="ghost" size="icon" aria-label="Delete rule" disabled={remove.isPending} onClick={() => remove.mutate({ id: rule.id })}>
                      <Trash2Icon />
                    </Button>
                  </li>
                );
              })}
            </ol>
            <Button variant="outline" className="self-start" disabled={apply.isPending} onClick={() => apply.mutate()}>
              <WandSparklesIcon data-icon="inline-start" />
              {apply.isPending ? "Applying…" : "Apply to uncategorized transactions"}
            </Button>
          </>
        )}

        <form onSubmit={onSubmit} className="flex flex-col gap-3 border-t pt-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[10rem_1fr]">
            <div className="flex flex-col gap-2">
              <Label>If the merchant…</Label>
              <Select items={MATCH_ITEMS} value={match} onValueChange={(v) => v && setMatch(v as RuleMatchType)}>
                <SelectTrigger className="w-full" aria-label="Match type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {MATCH_ITEMS.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="rule-value">Text</Label>
              <Input id="rule-value" name="value" placeholder="e.g. uber" required />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="flex flex-col gap-2">
              <Label>Direction (optional)</Label>
              <Select items={DIRECTION_ITEMS} value={direction} onValueChange={(v) => v && setDirection(v)}>
                <SelectTrigger className="w-full" aria-label="Direction">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {DIRECTION_ITEMS.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="rule-min">Min amount (optional)</Label>
              <Input id="rule-min" name="min" inputMode="decimal" placeholder="0.00" />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="rule-max">Max amount (optional)</Label>
              <Input id="rule-max" name="max" inputMode="decimal" placeholder="0.00" />
            </div>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex flex-1 flex-col gap-2">
              <Label>…set the category to</Label>
              <Select items={categoryItems} value={selectedCategory} onValueChange={(v) => v && setCategoryId(v)}>
                <SelectTrigger className="w-full" aria-label="Category">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {categoryItems.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Button type="submit" disabled={create.isPending || categoryItems.length === 0}>
              {create.isPending ? "Adding…" : "Add rule"}
            </Button>
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
        </form>
      </CardContent>
    </Card>
  );
}
