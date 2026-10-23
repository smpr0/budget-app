CREATE TYPE "public"."budget_scope" AS ENUM('this_month', 'future');--> statement-breakpoint
CREATE TYPE "public"."budget_system" AS ENUM('flex', 'category');--> statement-breakpoint
CREATE TYPE "public"."flex_bucket" AS ENUM('fixed', 'non_monthly', 'flexible');--> statement-breakpoint
CREATE TABLE "budget_settings" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"household_id" text NOT NULL,
	"system" "budget_system" DEFAULT 'category' NOT NULL,
	"default_scope" "budget_scope" DEFAULT 'future' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "budget_settings_household_unique" UNIQUE("household_id")
);
--> statement-breakpoint
CREATE TABLE "category_flex_buckets" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"household_id" text NOT NULL,
	"category_id" text NOT NULL,
	"bucket" "flex_bucket" NOT NULL,
	CONSTRAINT "category_flex_buckets_household_category_unique" UNIQUE("household_id","category_id")
);
--> statement-breakpoint
CREATE TABLE "flex_budgets" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"household_id" text NOT NULL,
	"month" date NOT NULL,
	"amount_cents" bigint NOT NULL,
	"rollover" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "flex_budgets_household_month_unique" UNIQUE("household_id","month")
);
--> statement-breakpoint
ALTER TABLE "budget_settings" ADD CONSTRAINT "budget_settings_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budget_settings" ADD CONSTRAINT "budget_settings_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "category_flex_buckets" ADD CONSTRAINT "category_flex_buckets_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "category_flex_buckets" ADD CONSTRAINT "category_flex_buckets_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "category_flex_buckets" ADD CONSTRAINT "category_flex_buckets_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "flex_budgets" ADD CONSTRAINT "flex_budgets_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "flex_budgets" ADD CONSTRAINT "flex_budgets_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "flex_budgets_household_idx" ON "flex_budgets" USING btree ("household_id");