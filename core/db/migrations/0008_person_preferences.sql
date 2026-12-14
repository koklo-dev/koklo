ALTER TABLE "organizations" ADD COLUMN "default_locale" text;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "default_time_zone" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "locale" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "format_region" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "time_zone" text;