-- KO-006: move the six flat roles of `members.role` to scoped grants (ADR 0006).
-- owner, admin → Owner, Admin on the organization; dev, designer → Developer, Designer in the Product space;
-- client, business → Client, Viewer in a Client space. `members.role` stays as is: the current routes still read it.
-- The module lists repeat the templates' `defaultModules` (`core/kit/src/space-templates.ts`); a test checks they match.

-- Every organization gets its Product space, led by its first owner.
INSERT INTO "core_spaces" ("organization_id", "template", "lead_id")
SELECT o."id", 'product', (
  SELECT m."user_id" FROM "members" m
  WHERE m."organization_id" = o."id" AND m."role" = 'owner'
  ORDER BY m."created_at", m."id" LIMIT 1
)
FROM "organizations" o
WHERE NOT EXISTS (
  SELECT 1 FROM "core_spaces" s WHERE s."organization_id" = o."id" AND s."template" = 'product'
);
--> statement-breakpoint
-- Organizations with clients or business people get one Client space. Nothing is shared with it: clients saw no
-- project before, and the business role keeps its access through the current routes until they use `can`.
INSERT INTO "core_spaces" ("organization_id", "template")
SELECT o."id", 'client'
FROM "organizations" o
WHERE EXISTS (
  SELECT 1 FROM "members" m WHERE m."organization_id" = o."id" AND m."role" IN ('client', 'business')
)
AND NOT EXISTS (
  SELECT 1 FROM "core_spaces" s WHERE s."organization_id" = o."id" AND s."template" = 'client'
);
--> statement-breakpoint
INSERT INTO "core_space_modules" ("space_id", "module_id", "organization_id")
SELECT s."id", d."module_id", s."organization_id"
FROM "core_spaces" s
JOIN (VALUES
  ('product', 'idea'), ('product', 'functional'), ('product', 'mockups'), ('product', 'tickets'),
  ('product', 'versions'), ('product', 'project-info'),
  ('client', 'idea'), ('client', 'functional'), ('client', 'versions'), ('client', 'project-info')
) AS d("template", "module_id") ON d."template" = s."template"
ON CONFLICT DO NOTHING;
--> statement-breakpoint
UPDATE "projects" p SET "space_id" = (
  SELECT s."id" FROM "core_spaces" s
  WHERE s."organization_id" = p."organization_id" AND s."template" = 'product'
  ORDER BY s."created_at", s."id" LIMIT 1
)
WHERE p."space_id" IS NULL;
--> statement-breakpoint
INSERT INTO "core_role_grants" ("organization_id", "user_id", "scope", "scope_id", "role")
SELECT m."organization_id", m."user_id", 'organization', m."organization_id", m."role"
FROM "members" m
WHERE m."role" IN ('owner', 'admin')
ON CONFLICT DO NOTHING;
--> statement-breakpoint
INSERT INTO "core_role_grants" ("organization_id", "user_id", "scope", "scope_id", "role")
SELECT m."organization_id", m."user_id", 'space', s."id"::text, r."role"
FROM "members" m
JOIN (VALUES
  ('dev', 'product', 'developer'), ('designer', 'product', 'designer'),
  ('client', 'client', 'client'), ('business', 'client', 'viewer')
) AS r("legacy", "template", "role") ON r."legacy" = m."role"
JOIN LATERAL (
  SELECT s."id" FROM "core_spaces" s
  WHERE s."organization_id" = m."organization_id" AND s."template" = r."template"
  ORDER BY s."created_at", s."id" LIMIT 1
) s ON true
ON CONFLICT DO NOTHING;
