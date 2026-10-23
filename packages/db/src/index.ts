export { db, type Database } from "./client";
export * from "./schema";
export * as schema from "./schema";
export { ensureHousehold, getScope, type Scope } from "./household";
export { hasCategories, seedDefaultCategories } from "./seed";
export { deleteExpiredDemoUsers } from "./demo";
export { getTableColumns } from "drizzle-orm";
export * from "drizzle-orm/sql";
