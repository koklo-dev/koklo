CREATE TABLE "idea_comments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" text NOT NULL,
	"space_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"page" text NOT NULL,
	"author_id" text,
	"side" text NOT NULL,
	"body" text NOT NULL,
	"status" text NOT NULL,
	"parent_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "idea_comments_side_check" CHECK ("idea_comments"."side" in ('client', 'team')),
	CONSTRAINT "idea_comments_status_check" CHECK ("idea_comments"."status" in ('open', 'answered'))
);

--> statement-breakpoint
ALTER TABLE "idea_comments" ADD CONSTRAINT "idea_comments_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "idea_comments" ADD CONSTRAINT "idea_comments_space_id_core_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."core_spaces"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "idea_comments" ADD CONSTRAINT "idea_comments_parent_id_idea_comments_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."idea_comments"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "idea_comments_organization_id_space_id_idx" ON "idea_comments" USING btree ("organization_id","space_id");
--> statement-breakpoint
CREATE INDEX "idea_comments_project_id_created_at_idx" ON "idea_comments" USING btree ("project_id","created_at");
--> statement-breakpoint
CREATE INDEX "idea_comments_author_id_project_id_created_at_idx" ON "idea_comments" USING btree ("author_id","project_id","created_at");
--> statement-breakpoint
CREATE INDEX "idea_comments_organization_id_project_id_parent_id_idx" ON "idea_comments" USING btree ("organization_id","project_id","parent_id");