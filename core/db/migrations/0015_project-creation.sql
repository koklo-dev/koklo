CREATE TABLE "project_creations" (
	"project_id" uuid PRIMARY KEY NOT NULL,
	"mode" text NOT NULL,
	"repository" text DEFAULT 'waiting' NOT NULL,
	"spec" text DEFAULT 'waiting' NOT NULL,
	"repository_created" boolean DEFAULT false NOT NULL,
	"failure" text,
	"attempts" integer DEFAULT 0 NOT NULL,
	"client_name" text,
	"client_email" text,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "description" text;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "content_locale" text DEFAULT 'en' NOT NULL;--> statement-breakpoint
ALTER TABLE "project_creations" ADD CONSTRAINT "project_creations_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_creations" ADD CONSTRAINT "project_creations_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
-- Projects made before KO-106 write their spec in their organization's language (ADR 0007), as a project made now does:
-- the language part of the tag (`fr-TG` gives `fr`), and English when Koklo does not ship that language.
UPDATE "projects" SET "content_locale" = CASE WHEN lower(split_part("organizations"."default_locale", '-', 1)) IN ('fr', 'en') THEN lower(split_part("organizations"."default_locale", '-', 1)) ELSE 'en' END FROM "organizations" WHERE "projects"."organization_id" = "organizations"."id" AND "organizations"."default_locale" IS NOT NULL;
