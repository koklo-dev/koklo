// Conventional Commits in English (docs/guides/naming.md). The scope is a module or core folder name,
// read from the workspace folders, plus a short list of repository-wide areas.
import { readdirSync } from "node:fs";

const WORKSPACE_GROUPS = ["apps", "core", "modules", "connectors", "packages", "templates"];

// Areas that are not a workspace folder. Keep this list short and documented in naming.md.
const REPOSITORY_SCOPES = [
  "repo", // monorepo layout, tooling, root configuration
  "ci", // GitHub workflows
  "deploy", // images, compose files, deployment
  "deps", // dependency updates (Dependabot)
  "deps-dev",
  "release", // release-please
  "develop", // release-please names its commits after the branch
  "main",
  "docs",
  "adr",
  "roadmap",
  "guides",
  "brand",
  "e2e",
  "agent", // the Koklo agent, wherever its code lives (core/llm, apps/api)
  "cla",
  "license",
];

const folders = (group) => {
  try {
    return readdirSync(new URL(`./${group}/`, import.meta.url), { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name);
  } catch {
    return [];
  }
};

export default {
  extends: ["@commitlint/config-conventional"],
  rules: {
    "scope-enum": [2, "always", [...new Set([...WORKSPACE_GROUPS.flatMap(folders), ...REPOSITORY_SCOPES])]],
    // scope-enum already limits scopes to kebab-case folder names; commitlint's kebab-case check
    // rejects names with digits such as "e2e", so it stays off.
    "scope-case": [0],
    // Dependabot and release-please write long URLs in bodies and footers.
    "body-max-line-length": [0],
    "footer-max-line-length": [0],
  },
};
