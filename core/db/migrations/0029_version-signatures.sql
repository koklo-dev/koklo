CREATE TABLE "version_entities" (
	"version_id" uuid NOT NULL,
	"organization_id" text NOT NULL,
	"project_id" uuid NOT NULL,
	"entity_id" uuid,
	"kind" text NOT NULL,
	"key" text NOT NULL,
	"path" text NOT NULL,
	"data" jsonb NOT NULL,
	"fingerprint" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "version_entities_version_id_kind_key_pk" PRIMARY KEY("version_id","kind","key")
);
--> statement-breakpoint
ALTER TABLE "project_versions" ADD COLUMN "validated_by" text;--> statement-breakpoint
ALTER TABLE "project_versions" ADD COLUMN "fingerprint" text;--> statement-breakpoint
ALTER TABLE "version_entities" ADD CONSTRAINT "version_entities_version_id_project_versions_id_fk" FOREIGN KEY ("version_id") REFERENCES "public"."project_versions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "version_entities" ADD CONSTRAINT "version_entities_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "version_entities" ADD CONSTRAINT "version_entities_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "version_entities" ADD CONSTRAINT "version_entities_entity_id_spec_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."spec_entities"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "version_entities_project" ON "version_entities" USING btree ("project_id");--> statement-breakpoint
ALTER TABLE "project_versions" ADD CONSTRAINT "project_versions_validated_by_users_id_fk" FOREIGN KEY ("validated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;