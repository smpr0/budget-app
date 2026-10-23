ALTER TYPE "public"."account_type" ADD VALUE 'real_estate' BEFORE 'other';--> statement-breakpoint
ALTER TABLE "accounts" ADD COLUMN "credit_limit_cents" bigint;