ALTER TABLE "mockups_comments" ALTER COLUMN "support" DROP NOT NULL;
--> statement-breakpoint
ALTER TABLE "mockups_comments" ADD COLUMN "kind" text DEFAULT 'word' NOT NULL;