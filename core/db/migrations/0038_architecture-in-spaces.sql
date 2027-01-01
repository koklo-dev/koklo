-- The product and client spaces made before the Architecture app existed get it, like the new ones (space templates
-- "product" and "client", KO-1310): without it nobody would hold architecture.read or architecture.write in a product
-- space, and the client could not read the architecture's plain-language summary (architecture.clientRead;
-- architecture.read stays withheld from the client's roles). The instance still turns the module on or off
-- (KOKLO_PREVIEW_MODULES).
INSERT INTO "core_space_modules" ("space_id", "module_id", "organization_id")
SELECT "id", 'architecture', "organization_id" FROM "core_spaces" WHERE "template" IN ('product', 'client')
ON CONFLICT DO NOTHING;
