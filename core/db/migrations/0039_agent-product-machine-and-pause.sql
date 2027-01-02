ALTER TABLE "core_agent_tokens" ADD COLUMN "client" text DEFAULT 'other' NOT NULL;--> statement-breakpoint
ALTER TABLE "core_agent_tokens" ADD COLUMN "machine" text;--> statement-breakpoint
ALTER TABLE "core_agent_tokens" ADD COLUMN "paused_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "core_agent_tokens" ADD COLUMN "paused_by" text;--> statement-breakpoint
ALTER TABLE "core_agent_tokens" ADD CONSTRAINT "core_agent_tokens_paused_by_users_id_fk" FOREIGN KEY ("paused_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_agent_tokens" ADD CONSTRAINT "core_agent_tokens_client_check" CHECK ("core_agent_tokens"."client" in ('claude-code', 'codex', 'cursor', 'other'));--> statement-breakpoint
UPDATE "core_agent_tokens" SET "client" = CASE WHEN lower("name") LIKE '%claude%' THEN 'claude-code' WHEN lower("name") LIKE '%codex%' THEN 'codex' WHEN lower("name") LIKE '%cursor%' THEN 'cursor' ELSE 'other' END;
