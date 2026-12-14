CREATE TABLE "fixture_child_notes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" text NOT NULL,
	"space_id" uuid NOT NULL,
	"sprint_id" uuid NOT NULL,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

--> statement-breakpoint
ALTER TABLE "fixture_child_notes" ADD CONSTRAINT "fixture_child_notes_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "fixture_child_notes" ADD CONSTRAINT "fixture_child_notes_space_id_core_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."core_spaces"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "fixture_child_notes" ADD CONSTRAINT "fixture_child_notes_sprint_id_fixture_sprints_id_fk" FOREIGN KEY ("sprint_id") REFERENCES "public"."fixture_sprints"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "fixture_child_notes_organization_id_space_id_idx" ON "fixture_child_notes" USING btree ("organization_id","space_id");