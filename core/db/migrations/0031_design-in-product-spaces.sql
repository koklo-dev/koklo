-- Custom SQL migration file, put your code below! ---- The product spaces made before the Design existed get it, like the new ones (space template "product", KO-701): without
-- it nobody would hold design.read there. The instance still turns the module on or off (KOKLO_PREVIEW_MODULES).
INSERT INTO "core_space_modules" ("space_id", "module_id", "organization_id")
SELECT "id", 'design', "organization_id" FROM "core_spaces" WHERE "template" = 'product'
ON CONFLICT DO NOTHING;
