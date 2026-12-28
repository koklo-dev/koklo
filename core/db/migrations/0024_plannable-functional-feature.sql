-- The Functional spec's features (KO-403) are planned for a version like the other plannable kinds: the default plan of
-- an element inserted by code that does not say where it goes covers them too (PLANNABLE_KINDS).
DROP TRIGGER "spec_entities_default_plan" ON "spec_entities";--> statement-breakpoint
CREATE TRIGGER "spec_entities_default_plan" BEFORE INSERT ON "spec_entities"
  FOR EACH ROW WHEN (
    NEW."planned_version_id" IS NULL AND NEW."kind" IN ('feature', 'functional.feature')
    AND current_setting('koklo.planning', true) IS DISTINCT FROM 'explicit'
  )
  EXECUTE FUNCTION "spec_entity_default_plan"();
