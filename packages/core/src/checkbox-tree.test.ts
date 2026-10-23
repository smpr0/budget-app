import { describe, expect, it } from "vitest";

import { allState, groupState, searchTree, toggleAll, toggleGroup, toggleItem, type TreeGroup } from "./checkbox-tree";

const groups: TreeGroup[] = [
  { id: "g1", label: "Food", items: [{ id: "a", label: "Groceries" }, { id: "b", label: "Restaurants" }] },
  { id: "g2", label: "Travel", items: [{ id: "c", label: "Flights" }] },
  { id: "g3", label: "Empty", items: [] },
];

describe("states", () => {
  it("is checked, indeterminate or unchecked by how many items are selected", () => {
    expect(groupState(groups[0]!, new Set())).toBe("unchecked");
    expect(groupState(groups[0]!, new Set(["a"]))).toBe("indeterminate");
    expect(groupState(groups[0]!, new Set(["a", "b"]))).toBe("checked");
    expect(groupState(groups[2]!, new Set(["a"]))).toBe("unchecked");
  });
  it("ignores selected ids that are not in the tree", () => {
    expect(groupState(groups[1]!, new Set(["a", "b"]))).toBe("unchecked");
    expect(allState(groups, new Set(["zzz"]))).toBe("unchecked");
  });
  it("computes the select-all state over every group", () => {
    expect(allState(groups, new Set(["a"]))).toBe("indeterminate");
    expect(allState(groups, new Set(["a", "b", "c"]))).toBe("checked");
    expect(allState([], new Set())).toBe("unchecked");
  });
});

describe("toggling", () => {
  it("a group box selects its items, and clears them when all were selected", () => {
    expect([...toggleGroup(groups[0]!, new Set(["c"]))].sort()).toEqual(["a", "b", "c"]);
    expect([...toggleGroup(groups[0]!, new Set(["a", "b", "c"]))]).toEqual(["c"]);
  });
  it("a group box in the indeterminate state selects the rest", () => {
    expect([...toggleGroup(groups[0]!, new Set(["a"]))].sort()).toEqual(["a", "b"]);
  });
  it("select all selects everything, then clears everything", () => {
    const all = toggleAll(groups, new Set());
    expect([...all].sort()).toEqual(["a", "b", "c"]);
    expect(toggleAll(groups, all).size).toBe(0);
    expect([...toggleAll(groups, new Set(["a"]))].sort()).toEqual(["a", "b", "c"]);
  });
  it("toggles one item and does not change the input set", () => {
    const start = new Set(["a"]);
    expect([...toggleItem("b", start)].sort()).toEqual(["a", "b"]);
    expect([...toggleItem("a", start)]).toEqual([]);
    expect([...start]).toEqual(["a"]);
  });
  it("a group in a searched subset only toggles the visible items", () => {
    const visible = searchTree(groups, "groc")[0]!;
    expect([...toggleGroup(visible, new Set())]).toEqual(["a"]);
  });
});

describe("searchTree", () => {
  it("returns everything for a blank query", () => {
    expect(searchTree(groups, "  ")).toHaveLength(3);
  });
  it("keeps matching items and drops empty groups", () => {
    expect(searchTree(groups, "REST")).toEqual([{ id: "g1", label: "Food", items: [{ id: "b", label: "Restaurants" }] }]);
  });
  it("keeps all items of a group whose name matches", () => {
    expect(searchTree(groups, "food")[0]!.items).toHaveLength(2);
  });
  it("returns nothing when nothing matches", () => {
    expect(searchTree(groups, "xyz")).toEqual([]);
  });
});
