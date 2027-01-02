CREATE TABLE "acceptance_reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" text NOT NULL,
	"space_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"campaign_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"commit" text NOT NULL,
	"content" jsonb NOT NULL,
	"fingerprint" text NOT NULL,
	"sent_by" text,
	"sent_at" timestamp with time zone NOT NULL,
	"withdrawn_at" timestamp with time zone,
	"decision" text,
	"words" text,
	"signed_by" text,
	"signed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "acceptance_reports_decision_check" CHECK ("acceptance_reports"."decision" in ('accepted', 'reserves', 'refused'))
);

--> statement-breakpoint
ALTER TABLE "acceptance_reports" ADD CONSTRAINT "acceptance_reports_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "acceptance_reports" ADD CONSTRAINT "acceptance_reports_space_id_core_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."core_spaces"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "acceptance_reports_organization_id_space_id_idx" ON "acceptance_reports" USING btree ("organization_id","space_id");
--> statement-breakpoint
CREATE INDEX "acceptance_reports_organization_id_campaign_id_sent_at_idx" ON "acceptance_reports" USING btree ("organization_id","campaign_id","sent_at");