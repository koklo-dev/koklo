CREATE TABLE "core_agent_confirmations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" text NOT NULL,
	"user_id" text NOT NULL,
	"token_id" uuid NOT NULL,
	"operation_id" text NOT NULL,
	"input" jsonb NOT NULL,
	"input_hash" text NOT NULL,
	"project_id" uuid,
	"status" text DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"decided_at" timestamp with time zone,
	"settled_at" timestamp with time zone,
	CONSTRAINT "core_agent_confirmations_status_check" CHECK ("core_agent_confirmations"."status" in ('pending', 'approved', 'denied', 'done', 'failed'))
);
--> statement-breakpoint
CREATE TABLE "core_agent_tokens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" text NOT NULL,
	"user_id" text NOT NULL,
	"space_id" uuid,
	"name" text NOT NULL,
	"token_hash" text NOT NULL,
	"token_prefix" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_used_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	CONSTRAINT "core_agent_tokens_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
ALTER TABLE "core_agent_confirmations" ADD CONSTRAINT "core_agent_confirmations_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_agent_confirmations" ADD CONSTRAINT "core_agent_confirmations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_agent_confirmations" ADD CONSTRAINT "core_agent_confirmations_token_id_core_agent_tokens_id_fk" FOREIGN KEY ("token_id") REFERENCES "public"."core_agent_tokens"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_agent_confirmations" ADD CONSTRAINT "core_agent_confirmations_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_agent_tokens" ADD CONSTRAINT "core_agent_tokens_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_agent_tokens" ADD CONSTRAINT "core_agent_tokens_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_agent_tokens" ADD CONSTRAINT "core_agent_tokens_space_id_core_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."core_spaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "core_agent_confirmations_lookup_idx" ON "core_agent_confirmations" USING btree ("token_id","operation_id","input_hash");--> statement-breakpoint
CREATE INDEX "core_agent_confirmations_person_idx" ON "core_agent_confirmations" USING btree ("organization_id","user_id","status");--> statement-breakpoint
CREATE INDEX "core_agent_tokens_org_user_idx" ON "core_agent_tokens" USING btree ("organization_id","user_id");