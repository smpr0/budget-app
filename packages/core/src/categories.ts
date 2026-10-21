export const CATEGORY_KINDS = ["income", "expense", "transfer"] as const;
export type CategoryKind = (typeof CATEGORY_KINDS)[number];

export type DefaultCategoryGroup = {
  name: string;
  kind: CategoryKind;
  categories: readonly string[];
};

/** Seeded for every new user. Transfers are excluded from spending and income totals. */
export const DEFAULT_CATEGORY_GROUPS: readonly DefaultCategoryGroup[] = [
  { name: "Income", kind: "income", categories: ["Paycheck", "Interest", "Other income"] },
  { name: "Housing", kind: "expense", categories: ["Rent & mortgage", "Utilities", "Home maintenance"] },
  { name: "Food & dining", kind: "expense", categories: ["Groceries", "Restaurants", "Coffee shops"] },
  { name: "Transportation", kind: "expense", categories: ["Gas", "Public transit", "Car payment", "Parking & tolls"] },
  { name: "Shopping", kind: "expense", categories: ["Clothing", "Electronics", "General shopping"] },
  { name: "Health", kind: "expense", categories: ["Medical", "Pharmacy", "Fitness"] },
  { name: "Entertainment", kind: "expense", categories: ["Subscriptions", "Movies & games", "Travel"] },
  { name: "Bills & fees", kind: "expense", categories: ["Phone", "Internet", "Insurance", "Fees"] },
  { name: "Other", kind: "expense", categories: ["Miscellaneous"] },
  { name: "Transfers", kind: "transfer", categories: ["Transfer"] },
];
