CREATE TABLE "project_client_invitations" (
	"invitation_id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"project_id" uuid NOT NULL,
	"name" text NOT NULL,
	"company" text
);
--> statement-breakpoint
ALTER TABLE "project_creations" ADD COLUMN "client_company" text;--> statement-breakpoint
ALTER TABLE "project_client_invitations" ADD CONSTRAINT "project_client_invitations_invitation_id_invitations_id_fk" FOREIGN KEY ("invitation_id") REFERENCES "public"."invitations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_client_invitations" ADD CONSTRAINT "project_client_invitations_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_client_invitations" ADD CONSTRAINT "project_client_invitations_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "project_client_invitations_project_idx" ON "project_client_invitations" USING btree ("project_id");