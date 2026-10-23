CREATE TABLE "recurring_overrides" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"household_id" text NOT NULL,
	"item_id" text NOT NULL,
	"date" date NOT NULL,
	"kind" text NOT NULL,
	"paid_on" date,
	"amount_cents" bigint,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "recurring_overrides_item_date_unique" UNIQUE("item_id","date")
);
--> statement-breakpoint
ALTER TABLE "recurring_items" ADD COLUMN "start_date" date;--> statement-breakpoint
ALTER TABLE "recurring_overrides" ADD CONSTRAINT "recurring_overrides_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recurring_overrides" ADD CONSTRAINT "recurring_overrides_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recurring_overrides" ADD CONSTRAINT "recurring_overrides_item_id_recurring_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."recurring_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "recurring_overrides_household_idx" ON "recurring_overrides" USING btree ("household_id","date");
--> statement-breakpoint
-- Existing items start at their latest payment (or next date); the next scan lowers it to the oldest payment it recognises.
UPDATE "recurring_items" SET "start_date" = coalesce("last_date", "next_date");
