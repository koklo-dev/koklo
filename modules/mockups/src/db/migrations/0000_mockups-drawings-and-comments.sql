CREATE TABLE "mockups_drawings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" text NOT NULL,
	"space_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"screen" text NOT NULL,
	"drawer" text NOT NULL,
	"token_id" uuid,
	"started_by" text,
	"steps" jsonb NOT NULL,
	"state" text NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"ended_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

--> statement-breakpoint
CREATE TABLE "mockups_comments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" text NOT NULL,
	"space_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"screen" text NOT NULL,
	"revision" integer NOT NULL,
	"support" text NOT NULL,
	"element_key" text,
	"point" jsonb,
	"author_id" text,
	"text" text NOT NULL,
	"parent_id" uuid,
	"resolved_at" timestamp with time zone,
	"resolved_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

--> statement-breakpoint
ALTER TABLE "mockups_drawings" ADD CONSTRAINT "mockups_drawings_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "mockups_drawings" ADD CONSTRAINT "mockups_drawings_space_id_core_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."core_spaces"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "mockups_comments" ADD CONSTRAINT "mockups_comments_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "mockups_comments" ADD CONSTRAINT "mockups_comments_space_id_core_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."core_spaces"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "mockups_drawings_organization_id_space_id_idx" ON "mockups_drawings" USING btree ("organization_id","space_id");
--> statement-breakpoint
CREATE INDEX "mockups_drawings_organization_id_project_id_screen_idx" ON "mockups_drawings" USING btree ("organization_id","project_id","screen");
--> statement-breakpoint
CREATE INDEX "mockups_comments_organization_id_space_id_idx" ON "mockups_comments" USING btree ("organization_id","space_id");
--> statement-breakpoint
CREATE INDEX "mockups_comments_organization_id_project_id_screen_idx" ON "mockups_comments" USING btree ("organization_id","project_id","screen");