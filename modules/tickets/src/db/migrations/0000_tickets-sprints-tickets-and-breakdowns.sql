CREATE TABLE "tickets_breakdowns" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" text NOT NULL,
	"space_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"version" text NOT NULL,
	"proposal" jsonb NOT NULL,
	"named_by" text NOT NULL,
	"created_by" text,
	"applied_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tickets_breakdowns_named_by_check" CHECK ("tickets_breakdowns"."named_by" in ('rules', 'koklo'))
);

--> statement-breakpoint
CREATE TABLE "tickets_sprints" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" text NOT NULL,
	"space_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"version" text NOT NULL,
	"number" integer NOT NULL,
	"starts_on" date NOT NULL,
	"ends_on" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

--> statement-breakpoint
CREATE TABLE "tickets_tickets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" text NOT NULL,
	"space_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"title" text NOT NULL,
	"version" text NOT NULL,
	"sprint" integer NOT NULL,
	"screen_id" text,
	"feature_ids" jsonb NOT NULL,
	"state" text DEFAULT 'to_do' NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"blocked_reason" text,
	"assignee_id" text,
	"created_by" text,
	"done_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tickets_tickets_state_check" CHECK ("tickets_tickets"."state" in ('to_do', 'in_progress', 'in_review', 'done'))
);

--> statement-breakpoint
ALTER TABLE "tickets_breakdowns" ADD CONSTRAINT "tickets_breakdowns_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "tickets_breakdowns" ADD CONSTRAINT "tickets_breakdowns_space_id_core_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."core_spaces"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "tickets_sprints" ADD CONSTRAINT "tickets_sprints_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "tickets_sprints" ADD CONSTRAINT "tickets_sprints_space_id_core_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."core_spaces"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "tickets_tickets" ADD CONSTRAINT "tickets_tickets_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "tickets_tickets" ADD CONSTRAINT "tickets_tickets_space_id_core_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."core_spaces"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "tickets_breakdowns_organization_id_space_id_idx" ON "tickets_breakdowns" USING btree ("organization_id","space_id");
--> statement-breakpoint
CREATE INDEX "tickets_breakdowns_organization_id_project_id_version_idx" ON "tickets_breakdowns" USING btree ("organization_id","project_id","version");
--> statement-breakpoint
CREATE INDEX "tickets_sprints_organization_id_space_id_idx" ON "tickets_sprints" USING btree ("organization_id","space_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "tickets_sprints_organization_id_project_id_version_number_unique" ON "tickets_sprints" USING btree ("organization_id","project_id","version","number");
--> statement-breakpoint
CREATE INDEX "tickets_tickets_organization_id_space_id_idx" ON "tickets_tickets" USING btree ("organization_id","space_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "tickets_tickets_organization_id_project_id_number_unique" ON "tickets_tickets" USING btree ("organization_id","project_id","number");
--> statement-breakpoint
CREATE INDEX "tickets_tickets_organization_id_project_id_version_sprint_idx" ON "tickets_tickets" USING btree ("organization_id","project_id","version","sprint");