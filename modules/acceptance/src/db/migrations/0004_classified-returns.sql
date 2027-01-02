ALTER TABLE "acceptance_returns" ADD COLUMN "group_id" text;
--> statement-breakpoint
ALTER TABLE "acceptance_returns" ADD COLUMN "proposed_class" text;
--> statement-breakpoint
ALTER TABLE "acceptance_returns" ADD COLUMN "proposed_reason" text;
--> statement-breakpoint
ALTER TABLE "acceptance_returns" ADD COLUMN "proposed_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "acceptance_returns" ADD COLUMN "ticket" text;
--> statement-breakpoint
ALTER TABLE "acceptance_returns" ADD COLUMN "planned_in" text;
--> statement-breakpoint
ALTER TABLE "acceptance_returns" ADD COLUMN "classified_by" text;
--> statement-breakpoint
ALTER TABLE "acceptance_returns" ADD COLUMN "classified_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "acceptance_returns" ADD CONSTRAINT "acceptance_returns_proposed_class_check" CHECK ("acceptance_returns"."proposed_class" in ('blocking', 'minor', 'change'));--> statement-breakpoint
UPDATE "acceptance_returns" SET "group_id" = "acceptance_trials"."group_id" FROM "acceptance_trials" WHERE "acceptance_returns"."trial_id" = "acceptance_trials"."id" AND "acceptance_returns"."group_id" IS NULL;
--> statement-breakpoint
UPDATE "acceptance_returns" SET "group_id" = "acceptance_scenarios"."group_id" FROM "acceptance_scenarios" WHERE "acceptance_returns"."campaign_id" = "acceptance_scenarios"."campaign_id" AND "acceptance_returns"."scenario_id" = "acceptance_scenarios"."scenario_id" AND "acceptance_returns"."group_id" IS NULL;
