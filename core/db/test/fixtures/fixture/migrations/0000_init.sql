CREATE TABLE "fixture_sprints" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" text NOT NULL,
	"space_id" uuid NOT NULL,
	"name" text NOT NULL,
	"starts_on" date NOT NULL,
	"points" integer DEFAULT 0 NOT NULL,
	"closed" boolean DEFAULT false NOT NULL,
	"owner_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

--> statement-breakpoint
CREATE TABLE "fixture_labels" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" text NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

--> statement-breakpoint
ALTER TABLE "fixture_sprints" ADD CONSTRAINT "fixture_sprints_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "fixture_sprints" ADD CONSTRAINT "fixture_sprints_space_id_core_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."core_spaces"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "fixture_labels" ADD CONSTRAINT "fixture_labels_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "fixture_sprints_organization_id_space_id_idx" ON "fixture_sprints" USING btree ("organization_id","space_id");
--> statement-breakpoint
CREATE INDEX "fixture_sprints_starts_on_idx" ON "fixture_sprints" USING btree ("starts_on");
--> statement-breakpoint
CREATE INDEX "fixture_labels_organization_id_idx" ON "fixture_labels" USING btree ("organization_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "fixture_labels_organization_id_name_unique" ON "fixture_labels" USING btree ("organization_id","name");