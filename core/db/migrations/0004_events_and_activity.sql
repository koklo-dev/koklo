CREATE TABLE "core_activity" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" text NOT NULL,
	"space_id" uuid,
	"project_id" uuid,
	"actor_kind" text NOT NULL,
	"user_id" text,
	"actor_id" text,
	"door" text,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	"operation_id" text NOT NULL,
	"message_key" text NOT NULL,
	"message_params" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"version" text,
	CONSTRAINT "core_activity_actor_kind_check" CHECK ("core_activity"."actor_kind" in ('person', 'agent', 'app', 'system')),
	CONSTRAINT "core_activity_door_check" CHECK ("core_activity"."door" in ('screen', 'mcp', 'agent'))
);
--> statement-breakpoint
CREATE TABLE "core_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" text NOT NULL,
	"space_id" uuid,
	"project_id" uuid,
	"actor_kind" text NOT NULL,
	"user_id" text,
	"actor_id" text,
	"door" text,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	"name" text NOT NULL,
	"payload" jsonb NOT NULL,
	"dispatched_at" timestamp with time zone,
	CONSTRAINT "core_events_actor_kind_check" CHECK ("core_events"."actor_kind" in ('person', 'agent', 'app', 'system')),
	CONSTRAINT "core_events_door_check" CHECK ("core_events"."door" in ('screen', 'mcp', 'agent'))
);
--> statement-breakpoint
ALTER TABLE "core_activity" ADD CONSTRAINT "core_activity_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_activity" ADD CONSTRAINT "core_activity_space_id_core_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."core_spaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_activity" ADD CONSTRAINT "core_activity_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_activity" ADD CONSTRAINT "core_activity_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_events" ADD CONSTRAINT "core_events_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_events" ADD CONSTRAINT "core_events_space_id_core_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."core_spaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_events" ADD CONSTRAINT "core_events_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_events" ADD CONSTRAINT "core_events_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "core_activity_org_occurred_idx" ON "core_activity" USING btree ("organization_id","occurred_at");--> statement-breakpoint
CREATE INDEX "core_activity_project_occurred_idx" ON "core_activity" USING btree ("project_id","occurred_at");--> statement-breakpoint
CREATE INDEX "core_events_pending_idx" ON "core_events" USING btree ("occurred_at") WHERE "core_events"."dispatched_at" is null;--> statement-breakpoint
CREATE INDEX "core_events_org_occurred_idx" ON "core_events" USING btree ("organization_id","occurred_at");