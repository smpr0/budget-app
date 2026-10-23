/**
 * A two-level checkbox tree (groups of items) with select-all and indeterminate states, as used by the filter panels.
 * Selections are sets of item ids; every function returns a new set and leaves the input alone. Generic on purpose:
 * it knows nothing about categories or accounts.
 */
export type TreeItem = { id: string; label: string };
export type TreeGroup = { id: string; label: string; items: readonly TreeItem[] };
export type CheckState = "checked" | "unchecked" | "indeterminate";

function stateOf(ids: readonly string[], selected: ReadonlySet<string>): CheckState {
  if (ids.length === 0) return "unchecked";
  const count = ids.filter((id) => selected.has(id)).length;
  return count === 0 ? "unchecked" : count === ids.length ? "checked" : "indeterminate";
}

/** Checked when every item of the group is selected, indeterminate when only some are. An empty group is unchecked. */
export function groupState(group: TreeGroup, selected: ReadonlySet<string>): CheckState {
  return stateOf(
    group.items.map((item) => item.id),
    selected,
  );
}

/** The state of the "Select all" box over every item in `groups`. */
export function allState(groups: readonly TreeGroup[], selected: ReadonlySet<string>): CheckState {
  return stateOf(
    groups.flatMap((group) => group.items.map((item) => item.id)),
    selected,
  );
}

function withAll(ids: readonly string[], selected: ReadonlySet<string>): Set<string> {
  const next = new Set(selected);
  const everySelected = ids.length > 0 && ids.every((id) => next.has(id));
  for (const id of ids) {
    if (everySelected) next.delete(id);
    else next.add(id);
  }
  return next;
}

/** Clicking a group box: selects all its items, or clears them when they were all selected (indeterminate selects). */
export function toggleGroup(group: TreeGroup, selected: ReadonlySet<string>): Set<string> {
  return withAll(
    group.items.map((item) => item.id),
    selected,
  );
}

/** Clicking "Select all": selects every item, or clears them all when everything was selected. */
export function toggleAll(groups: readonly TreeGroup[], selected: ReadonlySet<string>): Set<string> {
  return withAll(
    groups.flatMap((group) => group.items.map((item) => item.id)),
    selected,
  );
}

export function toggleItem(id: string, selected: ReadonlySet<string>): Set<string> {
  const next = new Set(selected);
  if (!next.delete(id)) next.add(id);
  return next;
}

/**
 * The groups that match a search: items whose label contains the text (case-insensitive), or every item of a group
 * whose own label matches. Groups left with no items are dropped. A blank query returns the groups unchanged.
 */
export function searchTree(groups: readonly TreeGroup[], query: string): TreeGroup[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [...groups];
  const result: TreeGroup[] = [];
  for (const group of groups) {
    if (group.label.toLowerCase().includes(needle)) {
      result.push(group);
      continue;
    }
    const items = group.items.filter((item) => item.label.toLowerCase().includes(needle));
    if (items.length > 0) result.push({ ...group, items });
  }
  return result;
}
