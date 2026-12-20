ALTER TABLE "core_agent_conversations" ADD COLUMN "context" jsonb;--> statement-breakpoint
ALTER TABLE "core_agent_messages" ADD COLUMN "parts" jsonb;