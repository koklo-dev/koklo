-- The product and client spaces made before the Technical app existed get it, like the new ones (space templates
-- "product" and "client", KO-1308): without it nobody would hold technical.read or technical.write in a product space,
-- and the client could not read the technique's plain-language summary (technical.clientRead; technical.read stays
-- withheld from the client's roles). The instance still turns the module on or off (KOKLO_PREVIEW_MODULES).
INSERT INTO "core_space_modules" ("space_id", "module_id", "organization_id")
SELECT "id", 'technical', "organization_id" FROM "core_spaces" WHERE "template" IN ('product', 'client')
ON CONFLICT DO NOTHING;
