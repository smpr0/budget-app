CREATE TABLE "debt_settings" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"household_id" text NOT NULL,
	"account_id" text NOT NULL,
	"apr_bps" integer DEFAULT 0 NOT NULL,
	"payment_cents" bigint DEFAULT 0 NOT NULL,
	"included" boolean DEFAULT true NOT NULL,
	CONSTRAINT "debt_settings_account_unique" UNIQUE("account_id"),
	CONSTRAINT "debt_settings_positive" CHECK ("debt_settings"."apr_bps" >= 0 and "debt_settings"."payment_cents" >= 0)
);
--> statement-breakpoint
ALTER TABLE "debt_settings" ADD CONSTRAINT "debt_settings_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "debt_settings" ADD CONSTRAINT "debt_settings_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "debt_settings" ADD CONSTRAINT "debt_settings_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;