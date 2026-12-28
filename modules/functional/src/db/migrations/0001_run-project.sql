-- A run belongs to its project and goes with it. The Kit cannot declare a reference to a core table.
DELETE FROM "functional_runs" WHERE "project_id" NOT IN (SELECT "id" FROM "public"."projects");
--> statement-breakpoint
ALTER TABLE "functional_runs" ADD CONSTRAINT "functional_runs_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;
