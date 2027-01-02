CREATE TABLE "tickets_screen_checks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" text NOT NULL,
	"space_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"ticket_id" uuid NOT NULL,
	"pull_request_id" uuid,
	"head_sha" text,
	"screen_id" text NOT NULL,
	"mockup_revision" integer,
	"support" text NOT NULL,
	"width" integer NOT NULL,
	"height" integer NOT NULL,
	"mockup_boxes" jsonb NOT NULL,
	"built_boxes" jsonb NOT NULL,
	"drifts" jsonb NOT NULL,
	"missing" jsonb NOT NULL,
	"drift" integer NOT NULL,
	"limit" integer NOT NULL,
	"passed" boolean NOT NULL,
	"agent_token_id" text,
	"pushed_by" text,
	"pushed_at" timestamp with time zone NOT NULL,
	"fix_requested_at" timestamp with time zone,
	"fix_requested_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tickets_screen_checks_support_check" CHECK ("tickets_screen_checks"."support" in ('desktop', 'phone', 'tablet'))
);

--> statement-breakpoint
CREATE TABLE "tickets_screen_captures" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" text NOT NULL,
	"space_id" uuid NOT NULL,
	"check_id" uuid NOT NULL,
	"png" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

--> statement-breakpoint
ALTER TABLE "tickets_screen_checks" ADD CONSTRAINT "tickets_screen_checks_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "tickets_screen_checks" ADD CONSTRAINT "tickets_screen_checks_space_id_core_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."core_spaces"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "tickets_screen_captures" ADD CONSTRAINT "tickets_screen_captures_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "tickets_screen_captures" ADD CONSTRAINT "tickets_screen_captures_space_id_core_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."core_spaces"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "tickets_screen_captures" ADD CONSTRAINT "tickets_screen_captures_check_id_tickets_screen_checks_id_fk" FOREIGN KEY ("check_id") REFERENCES "public"."tickets_screen_checks"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "tickets_screen_checks_organization_id_space_id_idx" ON "tickets_screen_checks" USING btree ("organization_id","space_id");
--> statement-breakpoint
CREATE INDEX "tickets_screen_checks_organization_id_ticket_id_pushed_at_idx" ON "tickets_screen_checks" USING btree ("organization_id","ticket_id","pushed_at");
--> statement-breakpoint
CREATE INDEX "tickets_screen_checks_organization_id_project_id_pushed_at_idx" ON "tickets_screen_checks" USING btree ("organization_id","project_id","pushed_at");
--> statement-breakpoint
CREATE INDEX "tickets_screen_captures_organization_id_space_id_idx" ON "tickets_screen_captures" USING btree ("organization_id","space_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "tickets_screen_captures_organization_id_check_id_unique" ON "tickets_screen_captures" USING btree ("organization_id","check_id");