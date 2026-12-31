-- Custom SQL migration file, put your code below! ---- The client spaces made before the client validated the design system get the Design, like the new ones (space
-- template "client", KO-703): she reads "La charte" in "Votre projet" and validates it (design.read, design.validate).
-- The instance still turns the module on or off (KOKLO_PREVIEW_MODULES).
INSERT INTO "core_space_modules" ("space_id", "module_id", "organization_id")
SELECT "id", 'design', "organization_id" FROM "core_spaces" WHERE "template" = 'client'
ON CONFLICT DO NOTHING;
