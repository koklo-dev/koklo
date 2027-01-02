CREATE TABLE "acceptance_release_notes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" text NOT NULL,
	"space_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"campaign_id" uuid NOT NULL,
	"lines" jsonb NOT NULL,
	"audience" text,
	"later" text,
	"later_version" text,
	"written_by" text NOT NULL,
	"written_at" timestamp with time zone NOT NULL,
	"edited_by" text,
	"edited_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "acceptance_release_notes_written_by_check" CHECK ("acceptance_release_notes"."written_by" in ('koklo', 'rules', 'team'))
);

--> statement-breakpoint
ALTER TABLE "acceptance_release_notes" ADD CONSTRAINT "acceptance_release_notes_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "acceptance_release_notes" ADD CONSTRAINT "acceptance_release_notes_space_id_core_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."core_spaces"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "acceptance_release_notes_organization_id_space_id_idx" ON "acceptance_release_notes" USING btree ("organization_id","space_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "acceptance_release_notes_organization_id_campaign_id_unique" ON "acceptance_release_notes" USING btree ("organization_id","campaign_id");