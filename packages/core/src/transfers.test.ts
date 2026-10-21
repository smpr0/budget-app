import { describe, expect, it } from "vitest";

import { transferLegNames } from "./transfers";

describe("transferLegNames", () => {
  it("names each leg after the other account", () => {
    expect(transferLegNames("Checking", "Savings")).toEqual({ out: "Transfer to Savings", in: "Transfer from Checking" });
  });
});
