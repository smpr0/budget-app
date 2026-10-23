import { describe, expect, it } from "vitest";

import {
  accountMatchesSearch,
  accountsCsv,
  applyAccountFilter,
  buildFilterTree,
  checkState,
  filterCountLabel,
  type FilterAccount,
  sortAccounts,
  toggleNode,
  updatedAtMs,
} from "./account-list";
import { sharesInTenths } from "./account-overview";

describe("sortAccounts", () => {
  const rows = [
    { name: "beta", type: "checking" as const, balanceCents: 500 },
    { name: "Alpha", type: "savings" as const, balanceCents: 900, lastTransactionDate: "2026-03-01" },
    { name: "gamma", type: "checking" as const, balanceCents: 100, lastSyncedAt: "2026-04-01T10:00:00Z" },
  ];
  const names = (sort: Parameters<typeof sortAccounts>[1]) => sortAccounts(rows, sort).map((r) => r.name);

  it("sorts by balance both ways, by name ignoring case, and by latest update", () => {
    expect(names("balance_desc")).toEqual(["Alpha", "beta", "gamma"]);
    expect(names("balance_asc")).toEqual(["gamma", "beta", "Alpha"]);
    expect(names("name_asc")).toEqual(["Alpha", "beta", "gamma"]);
    expect(names("updated_desc")).toEqual(["gamma", "Alpha", "beta"]);
  });

  it("puts the biggest debt first for 'high to low' on liabilities, and doesn't change the input", () => {
    const debts = [
      { name: "small", type: "credit_card" as const, balanceCents: -1_000 },
      { name: "big", type: "credit_card" as const, balanceCents: -9_000 },
    ];
    expect(sortAccounts(debts, "balance_desc").map((d) => d.name)).toEqual(["big", "small"]);
    expect(debts[0]!.name).toBe("small");
  });

  it("breaks ties by name", () => {
    const tied = [
      { name: "b", type: "cash" as const, balanceCents: 1 },
      { name: "a", type: "cash" as const, balanceCents: 1 },
    ];
    expect(sortAccounts(tied, "balance_desc").map((r) => r.name)).toEqual(["a", "b"]);
  });

  it("reads the later of the sync time and last transaction, 0 for neither", () => {
    expect(updatedAtMs({})).toBe(0);
    expect(updatedAtMs({ lastTransactionDate: "2026-01-02", lastSyncedAt: new Date("2026-01-01T00:00:00Z") })).toBe(Date.parse("2026-01-02T00:00:00Z"));
  });
});

const accounts: FilterAccount[] = [
  { id: "c1", name: "Checking", type: "checking", institution: "Chase", mask: "1234" },
  { id: "c2", name: "Savings", type: "savings", institution: null, mask: null },
  { id: "i1", name: "Brokerage", type: "investment", institution: "Fidelity", mask: null },
  { id: "l1", name: "Car loan", type: "loan", institution: null, mask: null },
  { id: "k1", name: "Visa", type: "credit_card", institution: "Chase", mask: "9876" },
];

describe("buildFilterTree", () => {
  it("nests select all > assets/liabilities > groups > accounts, leaving out empty groups", () => {
    const tree = buildFilterTree(accounts);
    expect(tree.label).toBe("Select all");
    expect(tree.accountIds).toHaveLength(5);
    expect(tree.children.map((side) => side.label)).toEqual(["Assets", "Liabilities"]);
    expect(tree.children[0]!.children.map((g) => g.label)).toEqual(["Cash", "Investments"]);
    expect(tree.children[1]!.children.map((g) => g.label)).toEqual(["Credit cards", "Loans"]);
    const cash = tree.children[0]!.children[0]!;
    expect(cash.children.map((a) => [a.label, a.detail])).toEqual([
      ["Checking", "Chase ••1234"],
      ["Savings", "Savings"],
    ]);
  });

  it("is empty for no accounts, and omits a side with no accounts", () => {
    expect(buildFilterTree([]).children).toEqual([]);
    expect(buildFilterTree(accounts.filter((a) => a.id === "l1")).children.map((s) => s.label)).toEqual(["Liabilities"]);
  });

  it("filters by search over name, institution, type and last four digits", () => {
    expect(buildFilterTree(accounts, "chase").accountIds.sort()).toEqual(["c1", "k1"]);
    expect(buildFilterTree(accounts, "9876").accountIds).toEqual(["k1"]);
    expect(buildFilterTree(accounts, "credit card").accountIds).toEqual(["k1"]);
    expect(buildFilterTree(accounts, "nothing").children).toEqual([]);
    expect(accountMatchesSearch(accounts[0]!, "   ")).toBe(true);
  });
});

describe("check state and toggling", () => {
  const tree = buildFilterTree(accounts);
  const assets = tree.children[0]!;
  const cash = assets.children[0]!;

  it("is unchecked, indeterminate or checked by how many below are selected", () => {
    expect(checkState(cash, new Set())).toBe("unchecked");
    expect(checkState(cash, new Set(["c1"]))).toBe("indeterminate");
    expect(checkState(cash, new Set(["c1", "c2"]))).toBe("checked");
    expect(checkState(assets, new Set(["c1", "c2"]))).toBe("indeterminate");
    expect(checkState({ accountIds: [] }, new Set(["c1"]))).toBe("unchecked");
  });

  it("selects everything below an unchecked or half-ticked node, and clears a ticked one", () => {
    const some = toggleNode(cash, new Set(["c1", "k1"]));
    expect([...some].sort()).toEqual(["c1", "c2", "k1"]);
    const cleared = toggleNode(cash, some);
    expect([...cleared]).toEqual(["k1"]);
  });

  it("select all selects every account and clears them again", () => {
    const all = toggleNode(tree, new Set());
    expect(all.size).toBe(5);
    expect(checkState(tree, all)).toBe("checked");
    expect(toggleNode(tree, all).size).toBe(0);
  });

  it("doesn't change the set it is given", () => {
    const selected = new Set(["c1"]);
    toggleNode(cash, selected);
    expect([...selected]).toEqual(["c1"]);
  });

  it("words the count", () => {
    expect(filterCountLabel(0)).toBe("0 filters selected");
    expect(filterCountLabel(1)).toBe("1 filter selected");
    expect(filterCountLabel(4)).toBe("4 filters selected");
  });
});

describe("applyAccountFilter", () => {
  it("keeps only the chosen accounts, all when none are chosen, and ignores unknown ids", () => {
    expect(applyAccountFilter(accounts, new Set(["c1", "nope"])).map((a) => a.id)).toEqual(["c1"]);
    expect(applyAccountFilter(accounts, new Set())).toHaveLength(5);
  });
});

describe("accountsCsv", () => {
  const withoutBom = (csv: string) => csv.replace(String.fromCharCode(0xfeff), "");
  it("writes a header and a row per account, liabilities negative, formulas neutralised", () => {
    const csv = accountsCsv([
      { name: "Checking", type: "checking", institution: "Chase", balanceCents: 123_456 },
      { name: "=EVIL()", type: "credit_card", institution: null, balanceCents: -5_000 },
    ]);
    expect(withoutBom(csv).split("\r\n")).toEqual([
      "Name,Group,Type,Institution,Balance",
      "Checking,Cash,Checking,Chase,1234.56",
      "'=EVIL(),Credit cards,Credit card,,-50.00",
      "",
    ]);
  });
  it("is just the header with no accounts", () => {
    expect(withoutBom(accountsCsv([]))).toBe("Name,Group,Type,Institution,Balance\r\n");
  });
});

describe("sharesInTenths", () => {
  it("always adds to 1000 (100%) when there is anything to share", () => {
    for (const values of [[1, 1, 1], [1, 2], [333, 333, 334], [5, 0, 5], [7]]) {
      expect(sharesInTenths(values).reduce((a, b) => a + b, 0)).toBe(1000);
    }
    expect(sharesInTenths([1, 1, 1])).toEqual([334, 333, 333]);
  });
  it("gives a zero value no share, and nothing when everything is zero", () => {
    expect(sharesInTenths([0, 4, 0])).toEqual([0, 1000, 0]);
    expect(sharesInTenths([0, 0])).toEqual([0, 0]);
    expect(sharesInTenths([])).toEqual([]);
  });
});
