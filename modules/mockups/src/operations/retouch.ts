/**
 * Retouching a drawn screen (KO-807, the Retouche tab): by hand (`mockups.retouch`: an element's text, its component
 * of the charte, its margin above, on every support that holds it) or by asking the agent (`mockups.askRetouch`: a
 * drawing session with the person's request, for one of the caller's local agents or for Koklo, starting from the
 * current revision). Both end in a new revision through `saveMockup` (sanitized, checked again), and the screen goes
 * back to "to review" through the Design, a screen with the client or validated included: she validates it again, her
 * validation staying with the old revision in the spec's history.
 */
import { Conflict, defineOperation, Invalid, NotFound, type OperationContext, z } from "@koklo/kit";
import {
  type ComponentLook,
  componentStyle,
  type RetouchChange,
  type RetouchComponent,
  retouchDocument,
} from "../domain/retouch.ts";
import { sanitizeDocument } from "../domain/sanitize.ts";
import { saveMockup } from "../domain/save.ts";
import { SUPPORT_IDS, type SupportId } from "../domain/screens.ts";
import { mockupAt, VersionId } from "../domain/stored.ts";
import { message } from "../messages.ts";
import { CheckLineOut, checkOut } from "./check.ts";
import { callerDrawer, DrawOut, kokloDrawing, type Prepared, saveKokloDrawing } from "./draw.ts";
import { Documents, DrawingOut, openDrawing, ScreenId } from "./drawings.ts";
import { refuseClient } from "./screens.ts";

const Support = z.enum(SUPPORT_IDS);
const ElementKey = z.string().trim().min(1).max(80);

/** The current revision of a screen and the sanitized document of each support it draws; `NotFound` when not drawn. */
async function currentOf(ctx: OperationContext, screenId: string, versionId?: string) {
  const stored = await mockupAt(ctx, screenId, versionId);
  const data = stored.data;
  if (!data) {
    throw new NotFound({
      key: "mockups.error.notDrawn",
      params: { id: screenId },
      message: `${screenId} is not drawn yet.`,
    });
  }
  const documents: Partial<Record<SupportId, string>> = {};
  for (const support of SUPPORT_IDS) {
    if (!data.supports.includes(support)) continue;
    const item = stored.documents.get(support);
    if (!item) continue;
    const clean = sanitizeDocument(String(item.data.html ?? ""));
    if (clean.ok) documents[support] = clean.html;
  }
  return { revision: data.revision, documents };
}

interface SystemRead {
  readonly system: {
    readonly colors: readonly { readonly name: string; readonly value: string }[];
    readonly components: readonly { readonly name: string; readonly look: ComponentLook | null }[];
  } | null;
}

/** The charte's component of that name (`design.system`), with the declarations its look gives. */
async function componentOf(ctx: OperationContext, name: string): Promise<RetouchComponent> {
  const read = await ctx
    .call<SystemRead>("design.system", { projectId: ctx.projectId })
    .catch(() => null);
  const system = read?.system;
  const found = system?.components.find(
    (component) => component.name.toLowerCase() === name.toLowerCase(),
  );
  if (!system || !found) {
    throw new Invalid({
      key: "mockups.error.noComponent",
      params: { component: name },
      message: `"${name}" is not a component of the design system (design.system).`,
    });
  }
  return { name: found.name, style: componentStyle(found.look, system.colors) };
}

export const RetouchOut = z.object({
  screen: z.string(),
  /** The new revision. */
  revision: z.number().int(),
  /** The supports whose document the retouch changed. */
  changed: z.array(Support),
  /** The supports that hold the element, changed or not. */
  holding: z.array(Support),
  /** The screen's state before; it is `to_review` after. */
  previousState: z.string(),
  /** Koklo's check of the new revision, as stored with it. */
  check: z.object({ lines: z.array(CheckLineOut) }),
  /** The later version the retouch was saved for (KO-810); null: the screen's own version. */
  versionId: z.string().nullable(),
});
export type RetouchRead = z.infer<typeof RetouchOut>;

export const retouchMockup = defineOperation({
  id: "mockups.retouch",
  summary:
    "Retouches an element of a screen's mockup by hand (KO-807, the Retouche tab): the element is the one whose data-k is `element` (see mockups.mockup); give its new `text` (an input's value; refused for an element holding several texts), the `component` of the design system it now is (a name of design.system's components, written as data-component and drawn with the component's look when the charte sets one; null takes it away), and/or its `marginAbove` in CSS px on `support` (left out: every support). The text and the component change on every support whose document holds the element. It saves a new revision \"retouched by\" the caller (sanitized, Koklo's check run again) and sets the screen back to \"to review\", a screen with the client or validated included: she validates the new revision again. A mockup follows its screen's versions (KO-810): `versionId` (0.2.0) retouches the mockup that version holds; a screen whose version is signed or its Design frozen is retouched for the next open version, as its change there (`versionId` in the answer). `revision` is the revision you read: if another was saved since, nothing is written. Refused when no support holds the element or nothing changes. Team only; needs design.write.",
  permission: "design.write",
  effect: "write",
  input: z
    .object({
      projectId: z.uuid(),
      screenId: ScreenId,
      element: ElementKey,
      text: z.string().max(500).optional(),
      component: z.string().trim().min(1).max(80).nullable().optional(),
      marginAbove: z.number().int().min(0).max(400).optional(),
      /** The support the margin is set on; left out, every support holding the element. */
      support: Support.optional(),
      revision: z.number().int().min(1).optional(),
      /** The version whose mockup is retouched (`0.2.0`, KO-810); left out, the screen's own. */
      versionId: VersionId.optional(),
    })
    .refine(
      (input) =>
        input.text !== undefined ||
        input.component !== undefined ||
        input.marginAbove !== undefined,
      { message: "Give a text, a component or a margin above.", path: ["text"] },
    ),
  output: RetouchOut,
  async run({ input, ctx }) {
    await refuseClient(ctx);
    const current = await currentOf(ctx, input.screenId, input.versionId);
    if (input.revision !== undefined && input.revision !== current.revision) {
      throw new Conflict({
        key: "mockups.error.revisionChanged",
        params: { id: input.screenId, revision: current.revision },
        message: `${input.screenId} is at version ${current.revision} now, not ${input.revision}: read it again.`,
      });
    }
    const component =
      input.component === undefined
        ? undefined
        : input.component === null
          ? null
          : await componentOf(ctx, input.component);
    const holding: SupportId[] = [];
    const changed: Partial<Record<SupportId, string>> = {};
    for (const support of SUPPORT_IDS) {
      const html = current.documents[support];
      if (html === undefined) continue;
      const change: RetouchChange = {
        text: input.text,
        component,
        marginAbove:
          input.support === undefined || input.support === support ? input.marginAbove : undefined,
      };
      const outcome = retouchDocument(html, input.element, change);
      if (outcome.kind === "missing") continue;
      holding.push(support);
      if (outcome.kind === "noText") {
        throw new Invalid({
          key: "mockups.error.noText",
          params: { element: input.element },
          message: `The element "${input.element}" holds several texts: retouch each by its own data-k, or ask the agent (mockups.askRetouch).`,
        });
      }
      if (outcome.kind === "changed") changed[support] = outcome.html;
    }
    if (holding.length === 0) {
      throw new NotFound({
        key: "mockups.error.noElement",
        params: { id: input.screenId, element: input.element },
        message: `No support of ${input.screenId} holds an element with data-k="${input.element}".`,
      });
    }
    if (Object.keys(changed).length === 0) {
      throw new Invalid({
        key: "mockups.error.nothingChanged",
        message: "The retouch changes nothing on the mockup.",
      });
    }
    const saved = await saveMockup(ctx, {
      screen: input.screenId,
      documents: changed,
      drawnBy: await callerDrawer(ctx),
      versionId: input.versionId,
    });
    return {
      screen: saved.screen,
      revision: saved.revision,
      changed: SUPPORT_IDS.filter((id) => changed[id] !== undefined),
      holding,
      previousState: saved.previousState,
      check: checkOut(saved.check) ?? { lines: [] },
      versionId: saved.versionId,
    };
  },
  log: ({ output }) =>
    message("mockups.log.retouched", { screen: output.screen, revision: output.revision }),
});

export const AskRetouchOut = z.object({
  screen: z.string(),
  drawer: z.enum(["agent", "koklo"]),
  /** The drawing session opened for the local agent, which finds it with mockups.drawings; null when Koklo drew. */
  drawing: DrawingOut.nullable(),
  /** What Koklo drew: the new revision, its check; null for a local agent, which pushes later. */
  drawn: DrawOut.nullable(),
});
export type AskRetouchRead = z.infer<typeof AskRetouchOut>;

type AskPrepared =
  | { readonly kind: "agent" }
  | { readonly kind: "koklo"; readonly prepared: Prepared };

export const askRetouch = defineOperation({
  id: "mockups.askRetouch",
  summary:
    'Asks an agent to retouch a drawn screen (KO-807, "Envoyer à l\'agent"): `request` is the person\'s words ("sur téléphone, le bouton reste visible en bas"), `element` the data-k of the element selected on the mockup, if any. `drawer` `agent` opens a drawing session for one of the caller\'s own agent tokens (`tokenId`, from agents.listTokens): the agent finds it with mockups.drawings (its `retouch` holds the request and the revision to start from), reads the current mockup in design.brief, changes only what is asked and pushes (mockups.push). `drawer` `koklo` has Koklo draw the new revision now with the organization\'s AI, from the current one, as mockups.draw does (a session whose steps the team follows, the check, one retry on what Koklo can fix); Koklo in its conversation passes the `documents` it retouched itself. Either way the new revision is "to review" again, a screen with the client or validated included. Refused for a screen not drawn. Team only; needs design.write.',
  permission: "design.write",
  effect: "write",
  asksKoklo: true,
  input: z
    .object({
      projectId: z.uuid(),
      screenId: ScreenId,
      request: z.string().trim().min(1).max(600),
      element: ElementKey.nullable().optional(),
      drawer: z.enum(["agent", "koklo"]),
      tokenId: z.uuid().optional(),
      documents: Documents.optional(),
      /** The version whose mockup is retouched (`0.2.0`, KO-810); left out, the screen's own. */
      versionId: VersionId.optional(),
    })
    .refine((input) => input.drawer === "koklo" || input.tokenId !== undefined, {
      message: "A local agent's retouch needs the agent token it waits for (tokenId).",
      path: ["tokenId"],
    }),
  output: AskRetouchOut,
  // Koklo's model calls run here, before the write's transaction opens.
  async prepare({ input, ctx }): Promise<AskPrepared> {
    await refuseClient(ctx);
    const current = await currentOf(ctx, input.screenId, input.versionId);
    if (input.drawer === "agent") return { kind: "agent" };
    const documents = input.documents
      ? Object.fromEntries(
          SUPPORT_IDS.flatMap((id) => {
            const html = input.documents?.[id];
            return typeof html === "string" ? [[id, html]] : [];
          }),
        )
      : undefined;
    const prepared = await kokloDrawing(
      ctx,
      {
        projectId: input.projectId,
        screenId: input.screenId,
        direction: "",
        ...(documents ? { documents } : {}),
        versionId: input.versionId,
      },
      {
        request: input.request,
        element: input.element ?? null,
        revision: current.revision,
        documents: current.documents,
      },
    );
    return { kind: "koklo", prepared };
  },
  async run({ input, ctx, prepared }) {
    const plan = prepared as AskPrepared;
    if (plan.kind === "koklo") {
      const drawn = await saveKokloDrawing(ctx, input, plan.prepared);
      return { screen: input.screenId, drawer: "koklo" as const, drawing: null, drawn };
    }
    await refuseClient(ctx);
    const drawing = await openDrawing(ctx, {
      projectId: input.projectId,
      screenId: input.screenId,
      drawer: "agent",
      tokenId: input.tokenId,
      retouch: { request: input.request, element: input.element ?? null },
    });
    return { screen: input.screenId, drawer: "agent" as const, drawing, drawn: null };
  },
  log: ({ output }) =>
    output.drawn
      ? message("mockups.log.retouchedByKoklo", {
          screen: output.screen,
          revision: output.drawn.revision,
        })
      : message("mockups.log.retouchAsked", {
          screen: output.screen,
          agent: output.drawing?.token?.name ?? "",
        }),
});
