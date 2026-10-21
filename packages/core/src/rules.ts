import type { Cents } from "./money";

export const RULE_MATCH_TYPES = ["contains", "equals", "startsWith"] as const;
export type RuleMatchType = (typeof RULE_MATCH_TYPES)[number];

export const RULE_DIRECTIONS = ["expense", "income"] as const;
export type RuleDirection = (typeof RULE_DIRECTIONS)[number];

/** "If the merchant <matchType> <value> (and the optional filters match), set the category." */
export type CategorizationRule = {
  merchantMatch: RuleMatchType;
  merchantValue: string;
  /** Only money out / money in. Null matches both. */
  direction: RuleDirection | null;
  /** Compared against the absolute amount. Null means no limit. */
  minAmountCents: Cents | null;
  maxAmountCents: Cents | null;
  categoryId: string;
};

export type RuleTarget = { merchant: string; amountCents: Cents };

const normalize = (text: string) => text.trim().replace(/\s+/g, " ").toLowerCase();

export function ruleMatches(rule: CategorizationRule, target: RuleTarget): boolean {
  const merchant = normalize(target.merchant);
  const value = normalize(rule.merchantValue);
  if (value === "") return false;

  const textMatches =
    rule.merchantMatch === "equals"
      ? merchant === value
      : rule.merchantMatch === "startsWith"
        ? merchant.startsWith(value)
        : merchant.includes(value);
  if (!textMatches) return false;

  if (rule.direction === "expense" && target.amountCents >= 0) return false;
  if (rule.direction === "income" && target.amountCents <= 0) return false;

  const size = Math.abs(target.amountCents);
  if (rule.minAmountCents !== null && size < rule.minAmountCents) return false;
  if (rule.maxAmountCents !== null && size > rule.maxAmountCents) return false;
  return true;
}

/** The category of the first matching rule. Callers pass rules already in priority order. */
export function categoryFromRules(rules: readonly CategorizationRule[], target: RuleTarget): string | null {
  return rules.find((rule) => ruleMatches(rule, target))?.categoryId ?? null;
}
