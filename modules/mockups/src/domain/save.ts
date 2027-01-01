/**
 * `mockups.save` (KO-802): the one way a mockup is written, used by the agent's push (KO-804), Koklo's drawing (KO-805)
 * and the retouches (KO-807). It is internal to the module, not an operation of its own: each caller is an operation
 * with its own permission (`design.write`) and door, and calls this in its transaction. A save sanitizes each support's
 * document (refusing one above 512 KB), writes the next revision of `design/mockups/S-nn.yaml` and the documents beside
 * it in the operation's one spec transaction, emits `mockups.revised`, and sets the screen back to "to review"
 * through the Design (`design.markScreenDrawn`, last, so a refusal there rolls the whole save back). A support the
 * revision does not draw again keeps its document from the previous revision.
 */
import { Invalid, type OperationContext } from "@koklo/kit";
import { DOCUMENT_MAX_BYTES, sanitizeDocument } from "./sanitize.ts";
import { SUPPORT_IDS, type SupportId } from "./screens.ts";
import { DOCUMENT_KIND, documentKeyOf, MOCKUP_KIND } from "./spec.ts";

export type Drawer = { readonly kind: "agent" | "koklo" | "person"; readonly name: string };

/** Koklo's check as the revision stores it (KO-803 computes it). */
export type StoredCheck = {
  readonly lines: readonly {
    readonly id: string;
    readonly status: "passed" | "warning";
    readonly detail?: string;
  }[];
};

/** `design/mockups/S-05.yaml` as the spec holds it. */
export interface MockupData {
  readonly screen: string;
  readonly revision: number;
  readonly supports: readonly SupportId[];
  readonly drawnBy: Drawer;
  readonly pushedBy?: string;
  readonly at: string;
  readonly address?: string;
  readonly removed?: Partial<Record<SupportId, readonly string[]>>;
  readonly check?: StoredCheck;
}

export interface SaveInput {
  readonly screen: string;
  /** The HTML of each support drawn in this revision; at least one. */
  readonly documents: Partial<Record<SupportId, string>>;
  readonly drawnBy: Drawer;
  /** Who sent it: a person's id, or `koklo`; left out, the person the call acts for. */
  readonly pushedBy?: string;
  /** When it is written; left out, now. */
  readonly at?: string;
  /** The page's address in the browser's bar (`reserver.salon-lumiere.fr`); left out, the previous revision's. */
  readonly address?: string;
  readonly check?: StoredCheck;
}

export interface SaveResult {
  readonly screen: string;
  readonly revision: number;
  readonly supports: SupportId[];
  /** What the sanitizer removed, per support drawn in this revision (empty lists left out). */
  readonly removed: Partial<Record<SupportId, string[]>>;
  /** The screen's state before: "to_review" again after. */
  readonly previousState: string;
}

/** `mockups.revised`: a screen has a new revision of its mockup. */
export interface RevisedEvent {
  readonly screen: string;
  readonly revision: number;
  readonly supports: SupportId[];
  readonly drawnBy: Drawer["kind"];
  /** How many kinds of things the sanitizer removed, all supports together. */
  readonly removed: number;
}

const kb = (bytes: number) => Math.ceil(bytes / 1024);

export async function saveMockup(ctx: OperationContext, input: SaveInput): Promise<SaveResult> {
  const drawn = SUPPORT_IDS.filter((id) => typeof input.documents[id] === "string");
  if (drawn.length === 0) {
    throw new Invalid({
      key: "mockups.error.noDocument",
      message: "A revision draws at least one support.",
    });
  }
  const cleaned = new Map<SupportId, string>();
  const removed: Partial<Record<SupportId, string[]>> = {};
  for (const support of drawn) {
    const result = sanitizeDocument(input.documents[support] as string);
    if (!result.ok) {
      throw new Invalid({
        key: "mockups.error.tooLarge",
        params: { support, size: kb(result.bytes), max: kb(DOCUMENT_MAX_BYTES) },
        message: `The ${support} document weighs ${kb(result.bytes)} KB: 512 KB at most.`,
      });
    }
    cleaned.set(support, result.html);
    if (result.removed.length > 0) removed[support] = [...result.removed];
  }

  const [mockups, documents] = await Promise.all([
    ctx.spec.list(MOCKUP_KIND),
    ctx.spec.list(DOCUMENT_KIND),
  ]);
  const current = mockups.find((item) => item.key === input.screen);
  const previous = current?.data as unknown as MockupData | undefined;
  const supports = SUPPORT_IDS.filter(
    (id) => cleaned.has(id) || (previous?.supports.includes(id) ?? false),
  );
  const revision = (previous?.revision ?? 0) + 1;
  const pushedBy = input.pushedBy ?? (ctx.actor.kind === "system" ? "koklo" : ctx.actor.userId);
  const data: MockupData = {
    screen: input.screen,
    revision,
    supports,
    drawnBy: input.drawnBy,
    pushedBy,
    at: input.at ?? new Date().toISOString(),
    ...((input.address ?? previous?.address)
      ? { address: input.address ?? previous?.address }
      : {}),
    ...(Object.keys(removed).length > 0 ? { removed } : {}),
    ...(input.check ? { check: input.check } : {}),
  };
  const yaml = data as unknown as Record<string, unknown>;
  await (current
    ? ctx.spec.write({
        op: "update",
        kind: MOCKUP_KIND,
        key: input.screen,
        baseVersion: current.version,
        data: yaml,
      })
    : ctx.spec.write({ op: "create", kind: MOCKUP_KIND, data: yaml }));
  for (const [support, html] of cleaned) {
    const key = documentKeyOf(input.screen, support);
    const held = documents.find((item) => item.key === key);
    const document = { screen: input.screen, support, html };
    if (!held) await ctx.spec.write({ op: "create", kind: DOCUMENT_KIND, data: document });
    else if (held.data.html !== html) {
      await ctx.spec.write({
        op: "update",
        kind: DOCUMENT_KIND,
        key,
        baseVersion: held.version,
        data: document,
      });
    }
  }
  const event: RevisedEvent = {
    screen: input.screen,
    revision,
    supports,
    drawnBy: input.drawnBy.kind,
    removed: Object.values(removed).reduce((sum, list) => sum + (list?.length ?? 0), 0),
  };
  await ctx.emit("mockups.revised", event);
  const marked = await ctx.call<{ previous: string }>("design.markScreenDrawn", {
    projectId: ctx.projectId,
    screenId: input.screen,
  });
  return { screen: input.screen, revision, supports, removed, previousState: marked.previous };
}
