CREATE TABLE "core_role_grants" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" text NOT NULL,
	"user_id" text NOT NULL,
	"scope" text NOT NULL,
	"scope_id" text NOT NULL,
	"role" text NOT NULL,
	"granted_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "core_role_grants_scope_check" CHECK ("core_role_grants"."scope" in ('organization', 'space', 'project')),
	CONSTRAINT "core_role_grants_organization_scope_check" CHECK ("core_role_grants"."scope" <> 'organization' or "core_role_grants"."scope_id" = "core_role_grants"."organization_id")
);
--> statement-breakpoint
CREATE TABLE "core_shares" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" text NOT NULL,
	"resource_kind" text NOT NULL,
	"resource_id" text NOT NULL,
	"from_space_id" uuid NOT NULL,
	"to_space_id" uuid NOT NULL,
	"view" text DEFAULT 'client' NOT NULL,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "core_shares_other_space_check" CHECK ("core_shares"."from_space_id" <> "core_shares"."to_space_id")
);
--> statement-breakpoint
CREATE TABLE "core_space_modules" (
	"space_id" uuid NOT NULL,
	"module_id" text NOT NULL,
	"organization_id" text NOT NULL,
	"enabled_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "core_space_modules_space_id_module_id_pk" PRIMARY KEY("space_id","module_id")
);
--> statement-breakpoint
CREATE TABLE "core_spaces" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" text NOT NULL,
	"template" text NOT NULL,
	"name" text,
	"lead_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "core_team_members" (
	"team_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "core_team_members_team_id_user_id_pk" PRIMARY KEY("team_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "core_teams" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" text NOT NULL,
	"space_id" uuid NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "space_id" uuid;--> statement-breakpoint
ALTER TABLE "core_role_grants" ADD CONSTRAINT "core_role_grants_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_role_grants" ADD CONSTRAINT "core_role_grants_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_role_grants" ADD CONSTRAINT "core_role_grants_granted_by_users_id_fk" FOREIGN KEY ("granted_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_shares" ADD CONSTRAINT "core_shares_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_shares" ADD CONSTRAINT "core_shares_from_space_id_core_spaces_id_fk" FOREIGN KEY ("from_space_id") REFERENCES "public"."core_spaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_shares" ADD CONSTRAINT "core_shares_to_space_id_core_spaces_id_fk" FOREIGN KEY ("to_space_id") REFERENCES "public"."core_spaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_shares" ADD CONSTRAINT "core_shares_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_space_modules" ADD CONSTRAINT "core_space_modules_space_id_core_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."core_spaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_space_modules" ADD CONSTRAINT "core_space_modules_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_space_modules" ADD CONSTRAINT "core_space_modules_enabled_by_users_id_fk" FOREIGN KEY ("enabled_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_spaces" ADD CONSTRAINT "core_spaces_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_spaces" ADD CONSTRAINT "core_spaces_lead_id_users_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_team_members" ADD CONSTRAINT "core_team_members_team_id_core_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."core_teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_team_members" ADD CONSTRAINT "core_team_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_teams" ADD CONSTRAINT "core_teams_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_teams" ADD CONSTRAINT "core_teams_space_id_core_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."core_spaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "core_role_grants_unique_idx" ON "core_role_grants" USING btree ("user_id","scope","scope_id","role");--> statement-breakpoint
CREATE INDEX "core_role_grants_org_user_idx" ON "core_role_grants" USING btree ("organization_id","user_id");--> statement-breakpoint
CREATE INDEX "core_role_grants_scope_idx" ON "core_role_grants" USING btree ("scope","scope_id");--> statement-breakpoint
CREATE UNIQUE INDEX "core_shares_resource_target_idx" ON "core_shares" USING btree ("resource_kind","resource_id","to_space_id");--> statement-breakpoint
CREATE INDEX "core_shares_target_idx" ON "core_shares" USING btree ("to_space_id");--> statement-breakpoint
CREATE INDEX "core_spaces_org_template_idx" ON "core_spaces" USING btree ("organization_id","template","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "core_teams_space_name_idx" ON "core_teams" USING btree ("space_id","name");--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_space_id_core_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."core_spaces"("id") ON DELETE no action ON UPDATE no action;