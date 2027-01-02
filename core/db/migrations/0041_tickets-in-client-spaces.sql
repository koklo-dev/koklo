-- The client spaces get the Tickets module, like the new ones (space template "client", KO-913): the client follows the
-- construction in her "Avancement" (tickets.clientRead, KO-912), never the tickets, the people or the agents
-- (tickets.read and tickets.manage are withheld from the client's roles). The instance still turns the module on or off
-- (KOKLO_PREVIEW_MODULES). Found by the tickets journey: without it her Avancement was refused.
INSERT INTO "core_space_modules" ("space_id", "module_id", "organization_id")
SELECT "id", 'tickets', "organization_id" FROM "core_spaces" WHERE "template" = 'client'
ON CONFLICT DO NOTHING;
