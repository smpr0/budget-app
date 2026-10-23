import { expect, it } from "vitest";
import { debtPayoff } from "./debt-payoff";

it("handles zero APR and a final partial payment", () => {
  const result = debtPayoff([{ id: "a", principalCents: 10001, aprBps: 0, paymentCents: 5000 }], "planned");
  expect(result.months).toBe(3);
  expect(result.interestCents).toBe(0);
});
it("bounds impossible payoff projections", () => {
  expect(debtPayoff([{ id: "a", principalCents: 10000, aprBps: 1200, paymentCents: 0 }], "planned").months).toBeNull();
});
it("rolls freed payments into remaining debts", () => {
  const debts = [{ id: "a", principalCents: 1000, aprBps: 0, paymentCents: 1000 }, { id: "b", principalCents: 5000, aprBps: 0, paymentCents: 1000 }];
  expect(debtPayoff(debts, "snowball").months).toBe(3);
  expect(debtPayoff(debts, "planned").months).toBe(5);
});
it("uses extra payments only for accelerated strategies", () => {
  const debts = [{ id: "a", principalCents: 10000, aprBps: 0, paymentCents: 1000 }];
  expect(debtPayoff(debts, "avalanche", 1000, 4000).months).toBe(3);
  expect(debtPayoff(debts, "planned", 1000, 4000).months).toBe(10);
});
it("rejects invalid money", () => {
  expect(() => debtPayoff([{ id: "a", principalCents: 0.1, aprBps: 0, paymentCents: 1 }], "planned")).toThrow();
});
