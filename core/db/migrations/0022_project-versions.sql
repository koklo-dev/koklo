CREATE TABLE "project_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" text NOT NULL,
	"project_id" uuid NOT NULL,
	"major" integer NOT NULL,
	"minor" integer NOT NULL,
	"patch" integer NOT NULL,
	"title" text DEFAULT '' NOT NULL,
	"goal" text DEFAULT '' NOT NULL,
	"state" text DEFAULT 'ideas' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"validated_at" timestamp with time zone,
	"delivered_at" timestamp with time zone,
	CONSTRAINT "project_versions_number_check" CHECK ("project_versions"."major" >= 0 and "project_versions"."minor" >= 0 and "project_versions"."patch" >= 0),
	CONSTRAINT "project_versions_state_check" CHECK ("project_versions"."state" in ('ideas', 'framing', 'with_client', 'changes_requested', 'validated', 'construction', 'acceptance', 'delivered'))
);
--> statement-breakpoint
CREATE TABLE "version_deliverables" (
	"version_id" uuid NOT NULL,
	"organization_id" text NOT NULL,
	"deliverable" text NOT NULL,
	"state" text DEFAULT 'open' NOT NULL,
	"changed_by" text,
	"changed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"reason" text,
	CONSTRAINT "version_deliverables_version_id_deliverable_pk" PRIMARY KEY("version_id","deliverable"),
	CONSTRAINT "version_deliverables_deliverable_check" CHECK ("version_deliverables"."deliverable" in ('functional', 'data', 'architecture', 'technical', 'security', 'design', 'quality', 'versions')),
	CONSTRAINT "version_deliverables_state_check" CHECK ("version_deliverables"."state" in ('open', 'frozen', 'dismissed'))
);
--> statement-breakpoint
ALTER TABLE "spec_entities" ADD COLUMN "planned_version_id" uuid;--> statement-breakpoint
ALTER TABLE "spec_entities" ADD COLUMN "retired_in_version_id" uuid;--> statement-breakpoint
ALTER TABLE "spec_entities" ADD COLUMN "committed_planned_for" text;--> statement-breakpoint
ALTER TABLE "project_versions" ADD CONSTRAINT "project_versions_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_versions" ADD CONSTRAINT "project_versions_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "version_deliverables" ADD CONSTRAINT "version_deliverables_version_id_project_versions_id_fk" FOREIGN KEY ("version_id") REFERENCES "public"."project_versions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "version_deliverables" ADD CONSTRAINT "version_deliverables_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "version_deliverables" ADD CONSTRAINT "version_deliverables_changed_by_users_id_fk" FOREIGN KEY ("changed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "project_versions_number_key" ON "project_versions" USING btree ("project_id","major","minor","patch");--> statement-breakpoint
ALTER TABLE "spec_entities" ADD CONSTRAINT "spec_entities_planned_version_id_project_versions_id_fk" FOREIGN KEY ("planned_version_id") REFERENCES "public"."project_versions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "spec_entities" ADD CONSTRAINT "spec_entities_retired_in_version_id_project_versions_id_fk" FOREIGN KEY ("retired_in_version_id") REFERENCES "public"."project_versions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
-- Every project has v0.1.0, in framing, from the moment it exists (ADR 0003), whoever inserts it.
CREATE FUNCTION "project_first_version"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO "project_versions" ("organization_id", "project_id", "major", "minor", "patch", "state")
  VALUES (NEW."organization_id", NEW."id", 0, 1, 0, 'framing');
  RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "projects_first_version" AFTER INSERT ON "projects"
  FOR EACH ROW EXECUTE FUNCTION "project_first_version"();--> statement-breakpoint
-- The projects made before versions existed get the same v0.1.0, and their spec elements are planned for it.
INSERT INTO "project_versions" ("organization_id", "project_id", "major", "minor", "patch", "state", "created_at")
SELECT "organization_id", "id", 0, 1, 0, 'framing', "created_at" FROM "projects";--> statement-breakpoint
UPDATE "spec_entities" SET "planned_version_id" = v."id"
FROM "project_versions" v
WHERE v."project_id" = "spec_entities"."project_id" AND "spec_entities"."kind" IN ('feature');--> statement-breakpoint
-- Code from before versions (rolling deploy, rollback) inserts elements without a plan, which would read as "Later" and
-- drop them from every version: they get the lowest unsigned version instead. Plannable kinds only (PLANNABLE_KINDS).
-- Code that plans says so in its transaction (koklo.planning), and its null stays "Later". The trigger can go once no
-- instance can run, or be rolled back to, a release without versions.
CREATE FUNCTION "spec_entity_default_plan"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  SELECT "id" INTO NEW."planned_version_id" FROM "project_versions"
  WHERE "project_id" = NEW."project_id" AND "state" IN ('ideas', 'framing', 'with_client', 'changes_requested')
  ORDER BY "major", "minor", "patch" LIMIT 1;
  RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "spec_entities_default_plan" BEFORE INSERT ON "spec_entities"
  FOR EACH ROW WHEN (
    NEW."planned_version_id" IS NULL AND NEW."kind" IN ('feature')
    AND current_setting('koklo.planning', true) IS DISTINCT FROM 'explicit'
  )
  EXECUTE FUNCTION "spec_entity_default_plan"();
