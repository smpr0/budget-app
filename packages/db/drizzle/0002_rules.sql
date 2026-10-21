CREATE TYPE "public"."rule_direction" AS ENUM('expense', 'income');--> statement-breakpoint
CREATE TYPE "public"."rule_match_type" AS ENUM('contains', 'equals', 'startsWith');--> statement-breakpoint
CREATE TABLE "rules" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"merchant_match" "rule_match_type" NOT NULL,
	"merchant_value" text NOT NULL,
	"direction" "rule_direction",
	"min_amount_cents" bigint,
	"max_amount_cents" bigint,
	"category_id" text NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "rules" ADD CONSTRAINT "rules_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rules" ADD CONSTRAINT "rules_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "rules_user_idx" ON "rules" USING btree ("user_id","sort_order");