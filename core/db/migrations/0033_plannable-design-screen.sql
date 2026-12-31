-- The Design's screens (KO-708) are planned for a version like the features (ADR 0003, PLANNABLE_KINDS): the default
-- plan of an element inserted by code that does not say where it goes covers them too.
DROP TRIGGER "spec_entities_default_plan" ON "spec_entities";--> statement-breakpoint
CREATE TRIGGER "spec_entities_default_plan" BEFORE INSERT ON "spec_entities"
  FOR EACH ROW WHEN (
    NEW."planned_version_id" IS NULL AND NEW."kind" IN ('feature', 'functional.feature', 'design.screen')
    AND current_setting('koklo.planning', true) IS DISTINCT FROM 'explicit'
  )
  EXECUTE FUNCTION "spec_entity_default_plan"();--> statement-breakpoint
-- The screens written before they were plannable belong to the version they were drawn up for: the lowest unsigned one,
-- as the trigger plans a new element. A project without versions keeps them in none.
UPDATE "spec_entities" AS "screen" SET "planned_version_id" = (
  SELECT "id" FROM "project_versions"
  WHERE "project_id" = "screen"."project_id" AND "state" IN ('ideas', 'framing', 'with_client', 'changes_requested')
  ORDER BY "major", "minor", "patch" LIMIT 1
)
WHERE "screen"."kind" = 'design.screen' AND "screen"."planned_version_id" IS NULL;
