CREATE TABLE "core_agent_authorizations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" text,
	"user_id" text,
	"flow" text NOT NULL,
	"client" text DEFAULT 'other' NOT NULL,
	"client_name" text NOT NULL,
	"client_id" text NOT NULL,
	"redirect_uri" text,
	"oauth_state" text,
	"code_challenge" text,
	"code_hash" text,
	"device_code_hash" text,
	"user_code" text,
	"polled_at" timestamp with time zone,
	"machine" text,
	"platform" text,
	"time_zone" text,
	"state" text DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"answered_at" timestamp with time zone,
	"token_id" uuid,
	"redeemed_at" timestamp with time zone,
	CONSTRAINT "core_agent_authorizations_code_hash_unique" UNIQUE("code_hash"),
	CONSTRAINT "core_agent_authorizations_device_code_hash_unique" UNIQUE("device_code_hash"),
	CONSTRAINT "core_agent_authorizations_flow_check" CHECK ("core_agent_authorizations"."flow" in ('code', 'device')),
	CONSTRAINT "core_agent_authorizations_state_check" CHECK ("core_agent_authorizations"."state" in ('pending', 'approved', 'refused', 'expired')),
	CONSTRAINT "core_agent_authorizations_client_check" CHECK ("core_agent_authorizations"."client" in ('claude-code', 'codex', 'cursor', 'other'))
);
--> statement-breakpoint
ALTER TABLE "core_agent_authorizations" ADD CONSTRAINT "core_agent_authorizations_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_agent_authorizations" ADD CONSTRAINT "core_agent_authorizations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_agent_authorizations" ADD CONSTRAINT "core_agent_authorizations_token_id_core_agent_tokens_id_fk" FOREIGN KEY ("token_id") REFERENCES "public"."core_agent_tokens"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "core_agent_authorizations_person_idx" ON "core_agent_authorizations" USING btree ("user_id","state");--> statement-breakpoint
CREATE INDEX "core_agent_authorizations_user_code_idx" ON "core_agent_authorizations" USING btree ("user_code");