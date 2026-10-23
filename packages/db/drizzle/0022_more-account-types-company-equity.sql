CREATE TYPE "public"."equity_company_status" AS ENUM('private', 'public');--> statement-breakpoint
CREATE TYPE "public"."equity_employment_status" AS ENUM('current', 'former');--> statement-breakpoint
CREATE TYPE "public"."equity_funding_round" AS ENUM('pre_seed', 'seed', 'series_a', 'series_b', 'series_c', 'series_d', 'series_e_plus', 'ipo');--> statement-breakpoint
CREATE TYPE "public"."equity_grant_type" AS ENUM('options', 'rsu', 'shares');--> statement-breakpoint
CREATE TYPE "public"."equity_valuation_method" AS ENUM('fmv_409a', 'preferred', 'custom');--> statement-breakpoint
CREATE TYPE "public"."equity_vesting_frequency" AS ENUM('monthly', 'quarterly', 'annually');--> statement-breakpoint
ALTER TYPE "public"."account_type" ADD VALUE 'vehicle';--> statement-breakpoint
ALTER TYPE "public"."account_type" ADD VALUE 'valuables';--> statement-breakpoint
ALTER TYPE "public"."account_type" ADD VALUE 'mortgage';--> statement-breakpoint
ALTER TYPE "public"."account_type" ADD VALUE 'other_liability';--> statement-breakpoint
ALTER TYPE "public"."account_type" ADD VALUE 'company_equity';--> statement-breakpoint
CREATE TABLE "equity_companies" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"household_id" text NOT NULL,
	"account_id" text NOT NULL,
	"manages_account" boolean DEFAULT true NOT NULL,
	"name" text NOT NULL,
	"status" "equity_company_status" DEFAULT 'private' NOT NULL,
	"employment_status" "equity_employment_status",
	"start_date" date,
	"valuation_method" "equity_valuation_method" NOT NULL,
	"fmv_price_micros" bigint,
	"preferred_price_micros" bigint,
	"custom_price_micros" bigint,
	"latest_funding_round" "equity_funding_round",
	"fully_diluted_shares" bigint,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "equity_grants" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"household_id" text NOT NULL,
	"company_id" text NOT NULL,
	"type" "equity_grant_type" NOT NULL,
	"quantity" bigint NOT NULL,
	"strike_price_micros" bigint,
	"grant_date" date NOT NULL,
	"cliff_months" integer DEFAULT 0 NOT NULL,
	"vesting_months" integer DEFAULT 0 NOT NULL,
	"vesting_frequency" "equity_vesting_frequency" DEFAULT 'monthly' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "equity_companies" ADD CONSTRAINT "equity_companies_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "equity_companies" ADD CONSTRAINT "equity_companies_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "equity_companies" ADD CONSTRAINT "equity_companies_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "equity_grants" ADD CONSTRAINT "equity_grants_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "equity_grants" ADD CONSTRAINT "equity_grants_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "equity_grants" ADD CONSTRAINT "equity_grants_company_id_equity_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."equity_companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "equity_companies_household_idx" ON "equity_companies" USING btree ("household_id");--> statement-breakpoint
CREATE INDEX "equity_companies_account_idx" ON "equity_companies" USING btree ("account_id");--> statement-breakpoint
CREATE INDEX "equity_grants_company_idx" ON "equity_grants" USING btree ("company_id");