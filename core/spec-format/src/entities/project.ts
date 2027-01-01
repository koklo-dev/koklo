import { z } from "zod";

const RepoSchema = z.strictObject({
  role: z.string().min(1),
  fournisseur: z.string().min(1),
  url: z.string().min(1),
});

export const ProjectManifestSchema = z.strictObject({
  projet: z.string().min(1),
  organisation: z.string().min(1),
  /**
   * 3 adds `planned_for` to element files and `versions.yaml` (ADR 0003); 4 adds the Design spec (`design/system.yaml`,
   * `design/supports.yaml`, `design/screens.yaml`, `design/screens/S-nn.yaml`, journeys with English keys, KO-701); 5 adds the
   * mockups (`design/mockups/S-nn.yaml` and one `design/mockups/S-nn/<support>.html` per support, KO-802); 6 the engine's
   * deliverables (`data/`, `tech/`, `api/endpoints/`, `nfr/`, `architecture/` in English, KO-1301). Their other
   * entities are those of 2.
   */
  spec_version: z.literal([1, 2, 3, 4, 5, 6]),
  extends: z.array(z.string()).default([]),
  repos: z.array(RepoSchema).default([]),
});

export type ProjectManifest = z.output<typeof ProjectManifestSchema>;
