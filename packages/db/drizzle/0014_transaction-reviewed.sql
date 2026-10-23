ALTER TABLE "transactions" ADD COLUMN "reviewed_at" timestamp with time zone;
--> statement-breakpoint
-- Everything that exists today counts as reviewed; only new imported and bank transactions start unreviewed.
UPDATE "transactions" SET "reviewed_at" = "created_at";
