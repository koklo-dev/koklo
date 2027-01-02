CREATE TABLE "tickets_pull_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" text NOT NULL,
	"space_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"ticket_id" uuid NOT NULL,
	"repository" text NOT NULL,
	"number" integer NOT NULL,
	"title" text NOT NULL,
	"head_branch" text NOT NULL,
	"base" text NOT NULL,
	"head_sha" text,
	"state" text DEFAULT 'open' NOT NULL,
	"agent_token_id" text,
	"person_id" text,
	"login" text,
	"opened_at" timestamp with time zone NOT NULL,
	"merged_at" timestamp with time zone,
	"checks" jsonb NOT NULL,
	"facts" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tickets_pull_requests_state_check" CHECK ("tickets_pull_requests"."state" in ('open', 'merged', 'closed'))
);

--> statement-breakpoint
ALTER TABLE "tickets_pull_requests" ADD CONSTRAINT "tickets_pull_requests_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "tickets_pull_requests" ADD CONSTRAINT "tickets_pull_requests_space_id_core_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."core_spaces"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "tickets_pull_requests_organization_id_space_id_idx" ON "tickets_pull_requests" USING btree ("organization_id","space_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "tickets_pull_requests_organization_id_project_id_repository_number_unique" ON "tickets_pull_requests" USING btree ("organization_id","project_id","repository","number");
--> statement-breakpoint
CREATE INDEX "tickets_pull_requests_organization_id_ticket_id_idx" ON "tickets_pull_requests" USING btree ("organization_id","ticket_id");