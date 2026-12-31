import { z } from "zod";
import { featureId, flowId, screenId } from "./ids.ts";

const step = z.strictObject({ libelle: z.string().min(1), ecran: screenId.optional() });

/** Business journey `design/flows/P-<slug>.yaml` (TK-103, B7 and B338 a). Step 1 is the starting point. */
export const LegacyFlowSchema = z.strictObject({
  id: flowId,
  titre: z.string().min(1),
  acteur: z.string().min(1),
  depart: step,
  etapes: z.array(step).default([]),
  erreurs: z
    .array(z.strictObject({ etape: z.number().int().min(1), texte: z.string().min(1) }))
    .default([]),
  fonctionnalites: z.array(featureId).default([]),
});

export type LegacyFlow = z.output<typeof LegacyFlowSchema>;

/**
 * The journey of the Design spec (format 4, KO-701): a title, a one-line description, its place among the journeys and
 * the order of its screens, with English keys. The same files may still hold a legacy journey.
 */
export const DesignFlowSchema = z.strictObject({
  id: flowId,
  title: z.string().min(1),
  description: z.string(),
  position: z.number().int().min(1),
  screens: z.array(screenId).default([]),
});

/** `design/flows/P-<slug>.yaml`: the legacy journey, or the Design spec's (format 4). */
export const FlowSchema = z.union([LegacyFlowSchema, DesignFlowSchema]);

export type Flow = z.output<typeof FlowSchema>;
export const isLegacyFlow = (flow: Flow): flow is LegacyFlow => "depart" in flow;
export type FlowStep = z.output<typeof step>;
