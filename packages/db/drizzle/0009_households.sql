CREATE TYPE "public"."household_role" AS ENUM('owner', 'member');--> statement-breakpoint
CREATE TABLE "household_invites" (
	"id" text PRIMARY KEY NOT NULL,
	"household_id" text NOT NULL,
	"token_hash" text NOT NULL,
	"created_by" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "household_invites_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "household_members" (
	"id" text PRIMARY KEY NOT NULL,
	"household_id" text NOT NULL,
	"user_id" text NOT NULL,
	"role" "household_role" DEFAULT 'member' NOT NULL,
	"joined_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "household_members_user_id_unique" UNIQUE("user_id")
);
--> statement-breakpoint
CREATE TABLE "households" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"owner_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "budgets" DROP CONSTRAINT "budgets_user_category_month_unique";--> statement-breakpoint
ALTER TABLE "categories" DROP CONSTRAINT "categories_user_name_unique";--> statement-breakpoint
ALTER TABLE "category_groups" DROP CONSTRAINT "category_groups_user_name_unique";--> statement-breakpoint
ALTER TABLE "recurring_items" DROP CONSTRAINT "recurring_items_user_merchant_kind_unique";--> statement-breakpoint
DROP INDEX "accounts_user_idx";--> statement-breakpoint
DROP INDEX "budgets_user_idx";--> statement-breakpoint
DROP INDEX "rules_user_idx";--> statement-breakpoint
DROP INDEX "transactions_user_date_idx";--> statement-breakpoint
DROP INDEX "goals_user_idx";--> statement-breakpoint
DROP INDEX "recurring_items_user_idx";--> statement-breakpoint
ALTER TABLE "accounts" ADD COLUMN "household_id" text;--> statement-breakpoint
ALTER TABLE "budgets" ADD COLUMN "household_id" text;--> statement-breakpoint
ALTER TABLE "categories" ADD COLUMN "household_id" text;--> statement-breakpoint
ALTER TABLE "category_groups" ADD COLUMN "household_id" text;--> statement-breakpoint
ALTER TABLE "rules" ADD COLUMN "household_id" text;--> statement-breakpoint
ALTER TABLE "transaction_splits" ADD COLUMN "household_id" text;--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "household_id" text;--> statement-breakpoint
ALTER TABLE "goal_accounts" ADD COLUMN "household_id" text;--> statement-breakpoint
ALTER TABLE "goals" ADD COLUMN "household_id" text;--> statement-breakpoint
ALTER TABLE "recurring_items" ADD COLUMN "household_id" text;--> statement-breakpoint
INSERT INTO "households" ("id", "name", "owner_id") SELECT gen_random_uuid()::text, coalesce(nullif(split_part(trim("name"), ' ', 1), ''), 'My') || '''s household', "id" FROM "user";--> statement-breakpoint
INSERT INTO "household_members" ("id", "household_id", "user_id", "role") SELECT gen_random_uuid()::text, "id", "owner_id", 'owner' FROM "households";--> statement-breakpoint
UPDATE "accounts" SET "household_id" = m."household_id" FROM "household_members" m WHERE m."user_id" = "accounts"."user_id";--> statement-breakpoint
UPDATE "budgets" SET "household_id" = m."household_id" FROM "household_members" m WHERE m."user_id" = "budgets"."user_id";--> statement-breakpoint
UPDATE "categories" SET "household_id" = m."household_id" FROM "household_members" m WHERE m."user_id" = "categories"."user_id";--> statement-breakpoint
UPDATE "category_groups" SET "household_id" = m."household_id" FROM "household_members" m WHERE m."user_id" = "category_groups"."user_id";--> statement-breakpoint
UPDATE "rules" SET "household_id" = m."household_id" FROM "household_members" m WHERE m."user_id" = "rules"."user_id";--> statement-breakpoint
UPDATE "transaction_splits" SET "household_id" = m."household_id" FROM "household_members" m WHERE m."user_id" = "transaction_splits"."user_id";--> statement-breakpoint
UPDATE "transactions" SET "household_id" = m."household_id" FROM "household_members" m WHERE m."user_id" = "transactions"."user_id";--> statement-breakpoint
UPDATE "goal_accounts" SET "household_id" = m."household_id" FROM "household_members" m WHERE m."user_id" = "goal_accounts"."user_id";--> statement-breakpoint
UPDATE "goals" SET "household_id" = m."household_id" FROM "household_members" m WHERE m."user_id" = "goals"."user_id";--> statement-breakpoint
UPDATE "recurring_items" SET "household_id" = m."household_id" FROM "household_members" m WHERE m."user_id" = "recurring_items"."user_id";--> statement-breakpoint
ALTER TABLE "accounts" ALTER COLUMN "household_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "budgets" ALTER COLUMN "household_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "categories" ALTER COLUMN "household_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "category_groups" ALTER COLUMN "household_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "rules" ALTER COLUMN "household_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "transaction_splits" ALTER COLUMN "household_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "transactions" ALTER COLUMN "household_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "goal_accounts" ALTER COLUMN "household_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "goals" ALTER COLUMN "household_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "recurring_items" ALTER COLUMN "household_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "household_invites" ADD CONSTRAINT "household_invites_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "household_invites" ADD CONSTRAINT "household_invites_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "household_members" ADD CONSTRAINT "household_members_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "household_members" ADD CONSTRAINT "household_members_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "households" ADD CONSTRAINT "households_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "household_invites_household_idx" ON "household_invites" USING btree ("household_id");--> statement-breakpoint
CREATE INDEX "household_members_household_idx" ON "household_members" USING btree ("household_id");--> statement-breakpoint
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budgets" ADD CONSTRAINT "budgets_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "categories" ADD CONSTRAINT "categories_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "category_groups" ADD CONSTRAINT "category_groups_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rules" ADD CONSTRAINT "rules_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transaction_splits" ADD CONSTRAINT "transaction_splits_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goal_accounts" ADD CONSTRAINT "goal_accounts_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goals" ADD CONSTRAINT "goals_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recurring_items" ADD CONSTRAINT "recurring_items_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "accounts_household_idx" ON "accounts" USING btree ("household_id");--> statement-breakpoint
CREATE INDEX "budgets_household_idx" ON "budgets" USING btree ("household_id");--> statement-breakpoint
CREATE INDEX "rules_household_idx" ON "rules" USING btree ("household_id","sort_order");--> statement-breakpoint
CREATE INDEX "transactions_household_date_idx" ON "transactions" USING btree ("household_id","date");--> statement-breakpoint
CREATE INDEX "goals_household_idx" ON "goals" USING btree ("household_id","status");--> statement-breakpoint
CREATE INDEX "recurring_items_household_idx" ON "recurring_items" USING btree ("household_id","status");--> statement-breakpoint
ALTER TABLE "budgets" ADD CONSTRAINT "budgets_household_category_month_unique" UNIQUE("household_id","category_id","month");--> statement-breakpoint
ALTER TABLE "categories" ADD CONSTRAINT "categories_household_name_unique" UNIQUE("household_id","name");--> statement-breakpoint
ALTER TABLE "category_groups" ADD CONSTRAINT "category_groups_household_name_unique" UNIQUE("household_id","name");--> statement-breakpoint
ALTER TABLE "recurring_items" ADD CONSTRAINT "recurring_items_household_merchant_kind_unique" UNIQUE("household_id","merchant_key","kind");