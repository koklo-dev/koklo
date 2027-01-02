ALTER TABLE "functional_change_requests" ADD COLUMN "origin" text DEFAULT 'validation' NOT NULL;
--> statement-breakpoint
ALTER TABLE "functional_change_requests" ADD CONSTRAINT "functional_change_requests_origin_check" CHECK ("functional_change_requests"."origin" in ('validation', 'acceptance'));