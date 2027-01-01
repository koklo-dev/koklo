-- The items of the engine's deliverables (KO-1301: Data, Technical, Architecture) are planned for a version like the
-- features and the Design's screens (PLANNABLE_KINDS): the default plan of an element inserted by code that does not say
-- where it goes covers them too. Their groups files and summaries are not planned.
DROP TRIGGER "spec_entities_default_plan" ON "spec_entities";--> statement-breakpoint
CREATE TRIGGER "spec_entities_default_plan" BEFORE INSERT ON "spec_entities"
  FOR EACH ROW WHEN (
    NEW."planned_version_id" IS NULL AND NEW."kind" IN (
      'feature', 'functional.feature', 'design.screen',
      'data.table', 'data.sample',
      'technical.choice', 'technical.operation', 'technical.requirement', 'technical.environment',
      'architecture.component', 'architecture.adr', 'architecture.flow'
    )
    AND current_setting('koklo.planning', true) IS DISTINCT FROM 'explicit'
  )
  EXECUTE FUNCTION "spec_entity_default_plan"();
