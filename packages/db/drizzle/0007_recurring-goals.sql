CREATE TYPE "public"."goal_status" AS ENUM('active', 'completed', 'archived');--> statement-breakpoint
CREATE TYPE "public"."goal_type" AS ENUM('savings');--> statement-breakpoint
CREATE TYPE "public"."recurring_frequency" AS ENUM('weekly', 'biweekly', 'semimonthly', 'monthly', 'quarterly', 'yearly');--> statement-breakpoint
CREATE TYPE "public"."recurring_kind" AS ENUM('expense', 'income');--> statement-breakpoint
CREATE TYPE "public"."recurring_source" AS ENUM('detected', 'manual');--> statement-breakpoint
CREATE TYPE "public"."recurring_status" AS ENUM('suggested', 'confirmed', 'dismissed');--> statement-breakpoint
CREATE TABLE "goal_accounts" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"goal_id" text NOT NULL,
	"account_id" text NOT NULL,
	"share_bps" integer NOT NULL,
	CONSTRAINT "goal_accounts_goal_account_unique" UNIQUE("goal_id","account_id"),
	CONSTRAINT "goal_accounts_share_range" CHECK ("goal_accounts"."share_bps" between 1 and 10000)
);
--> statement-breakpoint
CREATE TABLE "goals" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"type" "goal_type" DEFAULT 'savings' NOT NULL,
	"target_cents" bigint NOT NULL,
	"target_date" date,
	"planned_monthly_cents" bigint,
	"manual_cents" bigint DEFAULT 0 NOT NULL,
	"status" "goal_status" DEFAULT 'active' NOT NULL,
	"completed_on" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "goals_target_positive" CHECK ("goals"."target_cents" > 0),
	CONSTRAINT "goals_planned_not_negative" CHECK ("goals"."planned_monthly_cents" is null or "goals"."planned_monthly_cents" >= 0),
	CONSTRAINT "goals_manual_not_negative" CHECK ("goals"."manual_cents" >= 0)
);
--> statement-breakpoint
CREATE TABLE "recurring_items" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"merchant_key" text NOT NULL,
	"merchant" text NOT NULL,
	"kind" "recurring_kind" NOT NULL,
	"frequency" "recurring_frequency" NOT NULL,
	"expected_amount_cents" bigint NOT NULL,
	"variable" boolean DEFAULT false NOT NULL,
	"last_date" date,
	"next_date" date NOT NULL,
	"account_id" text,
	"category_id" text,
	"status" "recurring_status" DEFAULT 'suggested' NOT NULL,
	"source" "recurring_source" DEFAULT 'detected' NOT NULL,
	"previous_amount_cents" bigint,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "recurring_items_user_merchant_kind_unique" UNIQUE("user_id","merchant_key","kind"),
	CONSTRAINT "recurring_items_amount_sign" CHECK (("recurring_items"."kind" = 'expense' and "recurring_items"."expected_amount_cents" < 0) or ("recurring_items"."kind" = 'income' and "recurring_items"."expected_amount_cents" > 0))
);
--> statement-breakpoint
ALTER TABLE "goal_accounts" ADD CONSTRAINT "goal_accounts_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goal_accounts" ADD CONSTRAINT "goal_accounts_goal_id_goals_id_fk" FOREIGN KEY ("goal_id") REFERENCES "public"."goals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goal_accounts" ADD CONSTRAINT "goal_accounts_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goals" ADD CONSTRAINT "goals_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recurring_items" ADD CONSTRAINT "recurring_items_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recurring_items" ADD CONSTRAINT "recurring_items_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recurring_items" ADD CONSTRAINT "recurring_items_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "goal_accounts_account_idx" ON "goal_accounts" USING btree ("account_id");--> statement-breakpoint
CREATE INDEX "goals_user_idx" ON "goals" USING btree ("user_id","status");--> statement-breakpoint
CREATE INDEX "recurring_items_user_idx" ON "recurring_items" USING btree ("user_id","status");