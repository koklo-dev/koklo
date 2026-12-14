import { generateModuleMigration } from "@koklo/db/generate";
import { installedModules, loadModules } from "./modules.ts";

/**
 * `pnpm db:generate [name]`: writes the next migration of every installed module whose tables changed, in
 * `modules/<id>/src/db/migrations` (KO-008). The core's own tables keep `pnpm --filter @koklo/db generate`.
 */
const name = process.argv[2] ?? "migration";
loadModules();
for (const module of installedModules) {
  const tag = await generateModuleMigration(module, name);
  if (tag) console.log(`${module.id}: ${tag}`);
}
console.log("Module migrations up to date.");
