ALTER TABLE "core_spaces" ADD COLUMN "solo" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "project_client_invitations" ADD COLUMN "client_space_id" uuid;--> statement-breakpoint
ALTER TABLE "project_client_invitations" ADD CONSTRAINT "project_client_invitations_client_space_id_core_spaces_id_fk" FOREIGN KEY ("client_space_id") REFERENCES "public"."core_spaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- An invitation to a project whose project line is gone (the project was deleted) is canceled: it must never open the door
-- of the team's client space. Pending invitations in that state already are closed here.
UPDATE "invitations" SET "status" = 'canceled' WHERE "status" = 'pending' AND "role" IN ('client', 'business') AND NOT EXISTS (SELECT 1 FROM "project_client_invitations" WHERE "project_client_invitations"."invitation_id" = "invitations"."id");--> statement-breakpoint
CREATE FUNCTION "cancel_project_client_invitation"() RETURNS trigger AS $$
BEGIN
	UPDATE "invitations" SET "status" = 'canceled' WHERE "id" = OLD."invitation_id" AND "status" = 'pending';
	RETURN OLD;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER "project_client_invitations_cancel" AFTER DELETE ON "project_client_invitations" FOR EACH ROW EXECUTE FUNCTION "cancel_project_client_invitation"();
