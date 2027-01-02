/**
 * Modules of the version being built (v0.2.0): off unless the instance lists them in `KOKLO_PREVIEW_MODULES`, so that
 * `develop` stays releasable as v0.1.0. The versions operations are served when `framing` is listed. The flag goes away
 * when v0.2.0 ships.
 */
export const PREVIEW_MODULE_IDS = [
  "framing",
  "functional",
  "review",
  "versions",
  "design",
  "mockups",
  "data",
  "technical",
  "architecture",
  "tickets",
  "acceptance",
  "delivery",
  "agents",
] as const;
export type PreviewModuleId = (typeof PREVIEW_MODULE_IDS)[number];

const isPreview = (id: string): id is PreviewModuleId =>
  (PREVIEW_MODULE_IDS as readonly string[]).includes(id);

/** Reads the comma list of `KOKLO_PREVIEW_MODULES`; a name that is no preview module is a configuration error. */
export function previewModulesOf(value: string | undefined): PreviewModuleId[] {
  const names = (value ?? "")
    .split(",")
    .map((name) => name.trim())
    .filter((name) => name !== "");
  const unknown = names.filter((name) => !isPreview(name));
  if (unknown.length > 0) {
    throw new Error(
      `Invalid configuration (KOKLO_PREVIEW_MODULES: ${PREVIEW_MODULE_IDS.join(", ")}; got "${unknown.join(", ")}")`,
    );
  }
  const listed = [...new Set(names.filter(isPreview))];
  // The Functional module is opened from the Framing folder only.
  if (listed.includes("functional") && !listed.includes("framing")) {
    throw new Error(
      'Invalid configuration (KOKLO_PREVIEW_MODULES: "functional" needs "framing", which holds the only way to open it)',
    );
  }
  // The Review lists the deliverables of the framing folder, and where each one stands for the version.
  if (listed.includes("review") && !listed.includes("framing")) {
    throw new Error(
      'Invalid configuration (KOKLO_PREVIEW_MODULES: "review" needs "framing", whose deliverables it reviews)',
    );
  }
  // The Versions app submits what the framing froze for the version (KO-506).
  if (listed.includes("versions") && !listed.includes("framing")) {
    throw new Error(
      'Invalid configuration (KOKLO_PREVIEW_MODULES: "versions" needs "framing", whose frozen deliverables it submits)',
    );
  }
  // The Design is opened from the Framing folder's Design tile (KO-701).
  if (listed.includes("design") && !listed.includes("framing")) {
    throw new Error(
      'Invalid configuration (KOKLO_PREVIEW_MODULES: "design" needs "framing", which holds the only way to open it)',
    );
  }
  // The Mockups app draws the screens the Design lists (KO-801): it reads the Design's screens and supports.
  if (listed.includes("mockups") && !listed.includes("design")) {
    throw new Error(
      'Invalid configuration (KOKLO_PREVIEW_MODULES: "mockups" needs "design", whose screens it draws)',
    );
  }
  // The Data app is opened from the Framing folder's Data tile, and counted in its folder (KO-1304).
  if (listed.includes("data") && !listed.includes("framing")) {
    throw new Error(
      'Invalid configuration (KOKLO_PREVIEW_MODULES: "data" needs "framing", which holds the only way to open it)',
    );
  }
  // The Technical app is opened from the Framing folder's Technical tile, and counted in its folder (KO-1308).
  if (listed.includes("technical") && !listed.includes("framing")) {
    throw new Error(
      'Invalid configuration (KOKLO_PREVIEW_MODULES: "technical" needs "framing", which holds the only way to open it)',
    );
  }
  // The Architecture app is opened from the Framing folder's Architecture tile, and counted in its folder (KO-1310).
  if (listed.includes("architecture") && !listed.includes("framing")) {
    throw new Error(
      'Invalid configuration (KOKLO_PREVIEW_MODULES: "architecture" needs "framing", which holds the only way to open it)',
    );
  }
  // The Tickets app breaks a version signed in Versions down, one ticket per screen of the Design (KO-901).
  for (const needed of ["versions", "design"] as const) {
    if (listed.includes("tickets") && !listed.includes(needed)) {
      throw new Error(
        `Invalid configuration (KOKLO_PREVIEW_MODULES: "tickets" needs "${needed}", whose signed versions and screens it breaks down)`,
      );
    }
  }
  return listed;
}

/** Whether a module runs on this instance: every module does, except a preview module that is not listed. */
export const isModuleEnabled = (id: string, preview: readonly string[]): boolean =>
  !isPreview(id) || preview.includes(id);
