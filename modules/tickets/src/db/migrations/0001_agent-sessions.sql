CREATE TABLE "tickets_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" text NOT NULL,
	"space_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"ticket_id" uuid NOT NULL,
	"agent_token_id" text NOT NULL,
	"person_id" text NOT NULL,
	"client" text DEFAULT 'other' NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"ended_at" timestamp with time zone,
	"state" text DEFAULT 'working' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tickets_sessions_state_check" CHECK ("tickets_sessions"."state" in ('working', 'ended'))
);

--> statement-breakpoint
CREATE TABLE "tickets_session_steps" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" text NOT NULL,
	"space_id" uuid NOT NULL,
	"session_id" uuid NOT NULL,
	"at" timestamp with time zone NOT NULL,
	"source" text NOT NULL,
	"message_key" text,
	"params" jsonb,
	"words" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tickets_session_steps_source_check" CHECK ("tickets_session_steps"."source" in ('agent', 'github', 'koklo'))
);

--> statement-breakpoint
ALTER TABLE "tickets_sessions" ADD CONSTRAINT "tickets_sessions_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "tickets_sessions" ADD CONSTRAINT "tickets_sessions_space_id_core_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."core_spaces"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "tickets_session_steps" ADD CONSTRAINT "tickets_session_steps_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "tickets_session_steps" ADD CONSTRAINT "tickets_session_steps_space_id_core_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."core_spaces"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "tickets_sessions_organization_id_space_id_idx" ON "tickets_sessions" USING btree ("organization_id","space_id");
--> statement-breakpoint
CREATE INDEX "tickets_sessions_organization_id_ticket_id_state_idx" ON "tickets_sessions" USING btree ("organization_id","ticket_id","state");
--> statement-breakpoint
CREATE INDEX "tickets_sessions_organization_id_project_id_state_idx" ON "tickets_sessions" USING btree ("organization_id","project_id","state");
--> statement-breakpoint
CREATE INDEX "tickets_session_steps_organization_id_space_id_idx" ON "tickets_session_steps" USING btree ("organization_id","space_id");
--> statement-breakpoint
CREATE INDEX "tickets_session_steps_organization_id_session_id_at_idx" ON "tickets_session_steps" USING btree ("organization_id","session_id","at");