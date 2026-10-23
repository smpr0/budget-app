import { expect, it } from "vitest";
import { forecastCash, forecastStartingBalances } from "./forecast";
it("keeps unknown assets out of liquid cash", () => { expect(forecastStartingBalances([{ type: "other", balanceCents: 100 }, { type: "loan", balanceCents: -50 }])).toEqual({ cashCents: 0, otherAssetsCents: 100, liabilitiesCents: 50 }); });
const base = { cashCents: 10000, otherAssetsCents: 50000, liabilitiesCents: 20000, monthlyIncomeCents: 5000, monthlyExpensesCents: 3000, annualGrowthBps: 0, months: 12 };
it("routes surplus once and retains existing liabilities", () => { expect(forecastCash(base).at(-1)).toMatchObject({ cashCents: 34000, netWorthCents: 64000 }); });
it("exposes funding gaps without liquidating property", () => { expect(forecastCash({ ...base, monthlyIncomeCents: 0 }).at(-1)?.shortfallCents).toBe(26000); });
it("rejects unbounded projections", () => { expect(() => forecastCash({ ...base, months: 601 })).toThrow(); });
