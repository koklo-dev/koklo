ALTER TABLE "tickets_tickets" ADD COLUMN "defect" text;
--> statement-breakpoint
ALTER TABLE "tickets_tickets" ADD COLUMN "return_id" uuid;
--> statement-breakpoint
CREATE INDEX "tickets_tickets_organization_id_project_id_return_id_idx" ON "tickets_tickets" USING btree ("organization_id","project_id","return_id");
--> statement-breakpoint
ALTER TABLE "tickets_tickets" ADD CONSTRAINT "tickets_tickets_defect_check" CHECK ("tickets_tickets"."defect" in ('blocking', 'minor'));