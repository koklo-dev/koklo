-- The client spaces made before the client read the summary of the Data get the module, like the new ones (space
-- template "client", KO-1307): she reads its plain-language summary in "Votre projet" (data.clientRead), never the
-- team's working document (data.read is withheld from the client's roles). The instance still turns the module on or
-- off (KOKLO_PREVIEW_MODULES).
INSERT INTO "core_space_modules" ("space_id", "module_id", "organization_id")
SELECT "id", 'data', "organization_id" FROM "core_spaces" WHERE "template" = 'client'
ON CONFLICT DO NOTHING;
