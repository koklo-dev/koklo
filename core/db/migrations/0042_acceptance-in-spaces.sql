-- The product and client spaces made before the Acceptance app existed get it, like the new ones (space templates
-- "product" and "client", KO-1001): without it nobody would hold acceptance.read or acceptance.manage in a product
-- space, and the client could not play her trials nor sign the report (acceptance.clientRead, acceptance.clientTry,
-- acceptance.sign; acceptance.read, acceptance.manage and acceptance.comment stay withheld from the client's roles). The
-- instance still turns the module on or off (KOKLO_PREVIEW_MODULES).
INSERT INTO "core_space_modules" ("space_id", "module_id", "organization_id")
SELECT "id", 'acceptance', "organization_id" FROM "core_spaces" WHERE "template" IN ('product', 'client')
ON CONFLICT DO NOTHING;
