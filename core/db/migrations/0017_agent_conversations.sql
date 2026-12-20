CREATE TABLE "core_agent_conversations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" text NOT NULL,
	"project_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"title" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "core_agent_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"conversation_id" uuid NOT NULL,
	"role" text NOT NULL,
	"content" text NOT NULL,
	"proposal" jsonb,
	"redacted" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "core_agent_messages_role_check" CHECK ("core_agent_messages"."role" in ('user', 'assistant'))
);
--> statement-breakpoint
ALTER TABLE "core_agent_conversations" ADD CONSTRAINT "core_agent_conversations_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_agent_conversations" ADD CONSTRAINT "core_agent_conversations_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_agent_conversations" ADD CONSTRAINT "core_agent_conversations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_agent_messages" ADD CONSTRAINT "core_agent_messages_conversation_id_core_agent_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."core_agent_conversations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "core_agent_conversations_person_idx" ON "core_agent_conversations" USING btree ("project_id","user_id","updated_at");--> statement-breakpoint
CREATE INDEX "core_agent_messages_conversation_idx" ON "core_agent_messages" USING btree ("conversation_id","created_at");