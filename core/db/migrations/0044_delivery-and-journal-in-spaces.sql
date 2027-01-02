-- The product and client spaces made before the Delivery and Journal apps existed get them, like the new ones (space
-- templates "product" and "client", KO-1101, KO-1109): without them nobody would hold delivery.read, delivery.report
-- nor journal.read in a product space, and the client could not read her `Votre site` (delivery.clientRead; the
-- agency's delivery.read, delivery.report and journal.read stay withheld from the client's roles). The Journal is the
-- agency's only. The instance still turns the modules on or off (KOKLO_PREVIEW_MODULES).
INSERT INTO "core_space_modules" ("space_id", "module_id", "organization_id")
SELECT "id", 'delivery', "organization_id" FROM "core_spaces" WHERE "template" IN ('product', 'client')
ON CONFLICT DO NOTHING;--> statement-breakpoint
INSERT INTO "core_space_modules" ("space_id", "module_id", "organization_id")
SELECT "id", 'journal', "organization_id" FROM "core_spaces" WHERE "template" = 'product'
ON CONFLICT DO NOTHING;
