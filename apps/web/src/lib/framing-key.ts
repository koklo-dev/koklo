import { operationKey } from "./shared-reads.ts";

/**
 * The query of the Framing tile's line: read again when the project's spec changes. The key of the shared read of
 * `framing.overview` (KO-1280), so the tile, the Framing folder and the Review's windows read it once between them.
 */
export const framingKey = (projectId: string | undefined) =>
  operationKey("framing.overview", { projectId });
