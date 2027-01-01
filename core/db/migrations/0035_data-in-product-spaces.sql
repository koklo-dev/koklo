-- The product spaces made before the Data app existed get it, like the new ones (space template "product", KO-1304):
-- without it nobody would hold data.read or data.write there. The instance still turns the module on or off
-- (KOKLO_PREVIEW_MODULES). The client's spaces do not get it: the client reads none of the Data deliverable.
INSERT INTO "core_space_modules" ("space_id", "module_id", "organization_id")
SELECT "id", 'data', "organization_id" FROM "core_spaces" WHERE "template" = 'product'
ON CONFLICT DO NOTHING;
