import { defineOperation, Forbidden, type OperationContext, z } from "@koklo/kit";
import { mockupsDrawings } from "../db/tables.ts";
import {
  type DesignJourneyRow,
  type DesignScreenRow,
  type DesignSupportRow,
  journeysOf,
  keptSupports,
  listValidated,
  MOCKUP_SCREEN_STATES,
  type StoredMockup,
  SUPPORT_IDS,
  startScreen,
} from "../domain/screens.ts";
import { MOCKUP_KIND } from "../domain/spec.ts";
import { mockupAt } from "../domain/stored.ts";

/** A version of the project, as the Design names them (`0.2.0`, or `v0.2.0`). */
const VersionNumber = z
  .string()
  .regex(/^v?\d+\.\d+\.\d+$/)
  .transform((value) => value.replace(/^v/, ""));

const ScreenOut = z.object({
  id: z.string(),
  title: z.string(),
  journey: z.string().nullable(),
  /** The features it serves (`F-016`). */
  features: z.array(z.string()),
  state: z.enum(MOCKUP_SCREEN_STATES),
  /** The current revision of its mockup and the supports drawn; null while it is not drawn. */
  mockup: z
    .object({ revision: z.number().int(), supports: z.array(z.enum(SUPPORT_IDS)) })
    .nullable(),
});

export const ScreensOut = z.object({
  /** The team validated the list of screens (KO-707): before, there is nothing to draw. */
  listValidated: z.boolean(),
  /** The version whose screens these are (`0.1.0`); null for a project without versions. */
  version: z.string().nullable(),
  /** The journeys in order, each with its screens in order; the screens of no journey last, with a null id. */
  journeys: z.array(
    z.object({
      id: z.string().nullable(),
      title: z.string().nullable(),
      screens: z.array(ScreenOut),
    }),
  ),
  /** The screen the window opens on: the first to draw, else the first to review, else the first; null for none. */
  start: z.string().nullable(),
  /** The supports kept for the version, the main one first. */
  supports: z.array(
    z.object({ id: z.enum(SUPPORT_IDS), width: z.number().int(), clientValidates: z.boolean() }),
  ),
  /** The first name of the project's client ("Chez Marie"); null when none can be read. */
  client: z.string().nullable(),
});
export type ScreensRead = z.infer<typeof ScreensOut>;

interface DesignScreensRead {
  readonly list: { readonly state: string } | null;
  readonly screens: readonly DesignScreenRow[];
  readonly version: string | null;
}

/**
 * The screens are the agency's work in progress: the client side, who holds `design.read` for her own pages, reads her
 * screens in "Votre projet" (`design.clientScreens`, KO-710). `team.members` is what only the people who work on the
 * project hold, as in the Design.
 */
export async function refuseClient(ctx: OperationContext): Promise<void> {
  if (!(await ctx.can("team.members"))) {
    throw new Forbidden({
      key: "mockups.error.teamOnly",
      message: "The Mockups app is the agency's; the client reads her screens in her project.",
    });
  }
}

/** The project's client's first name, from the project's people; null when none can be read. */
export async function clientOf(ctx: OperationContext): Promise<string | null> {
  if (!ctx.projectId) return null;
  try {
    const { clients } = await ctx.call<{ clients: { name: string; role: string | null }[] }>(
      "projects.people",
      { projectId: ctx.projectId },
    );
    const client = clients.find((person) => person.role !== "business") ?? clients[0];
    return client?.name.trim().split(/\s+/)[0] || null;
  } catch {
    // Someone who may not read the project's people reads the catalog's word for the client.
    return null;
  }
}

export const listScreens = defineOperation({
  id: "mockups.screens",
  summary:
    "Lists the screens to draw in the Mockups app (KO-801), once the team validated the list of screens: the journeys of the Design in their order, each with its screens in order (id, title, the features it serves, where each stands: to_draw, drawing while a local agent or Koklo draws it, to_review, with_client, validated, and its mockup's current revision with the supports drawn, or null while it is not drawn), the screens of no journey last; the screen to open first (the first to draw, else the first to review); the supports kept for the version, the main one first (phone, desktop, tablet, with their width and whether the client validates on them); the client's first name. `versionId` (0.2.0) reads the screens that version touches, else the version the person's desktop follows. `listValidated` false and nothing else while the list is not validated. The agency's: the client reads her screens with design.clientScreens.",
  permission: "design.read",
  effect: "read",
  input: z.object({ projectId: z.uuid(), versionId: VersionNumber.optional() }),
  output: ScreensOut,
  async run({ input, ctx }) {
    await refuseClient(ctx);
    const read = (versionId?: string) =>
      ctx.call<DesignScreensRead>("design.screens", {
        projectId: input.projectId,
        ...(versionId ? { versionId } : {}),
      });
    const first = await read(input.versionId);
    if (!listValidated(first.list)) {
      return {
        listValidated: false,
        version: first.version,
        journeys: [],
        start: null,
        supports: [],
        client: null,
      };
    }
    // Without a version asked, the screens of the version the desktop follows (as the Design's overview counts them).
    const version = input.versionId ?? first.version;
    const [screens, journeys, supports, mockups, running, client] = await Promise.all([
      input.versionId === undefined && version !== null ? read(version) : first,
      ctx.call<{ journeys: DesignJourneyRow[] }>("design.journeys", { projectId: input.projectId }),
      ctx.call<{ supports: DesignSupportRow[] }>("design.supports", { projectId: input.projectId }),
      ctx.spec.list(MOCKUP_KIND),
      ctx.db.select(mockupsDrawings, { where: { projectId: input.projectId, state: "running" } }),
      clientOf(ctx),
    ]);
    // A mockup follows its screen's versions (KO-810): each screen's mockup as the version holds it.
    const held = await Promise.all(
      screens.screens.map((screen) =>
        mockupAt(ctx, screen.id, version, { mockups, documents: [] }),
      ),
    );
    const lines = journeysOf({
      screens: screens.screens,
      journeys: journeys.journeys,
      mockups: held.flatMap((item) => (item.data ? [item.data as unknown as StoredMockup] : [])),
      drawing: new Set(running.map((drawing) => drawing.screen)),
    });
    return {
      listValidated: true,
      version,
      journeys: lines,
      start: startScreen(lines) ?? null,
      supports: keptSupports(supports.supports).map(({ id, width, clientValidates }) => ({
        id,
        width,
        clientValidates,
      })),
      client,
    };
  },
});
