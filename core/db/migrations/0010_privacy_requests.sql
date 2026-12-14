CREATE TABLE "core_privacy_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" text NOT NULL,
	"user_id" text NOT NULL,
	"organization_id" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"archive" jsonb,
	"token_hash" text,
	"expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ready_at" timestamp with time zone,
	CONSTRAINT "core_privacy_requests_kind_check" CHECK ("core_privacy_requests"."kind" in ('person-export', 'organization-export', 'erasure')),
	CONSTRAINT "core_privacy_requests_status_check" CHECK ("core_privacy_requests"."status" in ('pending', 'ready'))
);
--> statement-breakpoint
ALTER TABLE "core_privacy_requests" ADD CONSTRAINT "core_privacy_requests_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_privacy_requests" ADD CONSTRAINT "core_privacy_requests_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "core_privacy_requests_user_idx" ON "core_privacy_requests" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "core_privacy_requests_expires_idx" ON "core_privacy_requests" USING btree ("expires_at");