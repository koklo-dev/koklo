import { defineProposal, Invalid, type OperationContext } from "@koklo/kit";
import { proposePagesInstructions } from "../agent/instructions.ts";
import {
  IDEA_PAGE_IDS,
  type IdeaPageId,
  isIdeaPageId,
  pageMessageKey,
  REQUIRED_PAGE,
} from "../domain/pages.ts";
import { storedPages } from "./shared.ts";

/** The most pages one proposal keeps: the four pages besides the need. The server enforces it, not the screen. */
export const MAX_PROPOSED_PAGES = IDEA_PAGE_IDS.length - 1;

interface MissingPage {
  readonly id: IdeaPageId;
  /** The version of the empty page the file already holds, or null while nobody wrote it. */
  readonly version: number | null;
  /** The page's title in the person's language: what the card shows. */
  readonly title: string;
}

/** What `prepare` read: the pages Koklo may fill, and the titles it may be matched by. */
export interface ProposalState {
  readonly missing: readonly MissingPage[];
}

/**
 * What the pages may add to the prompt: the agent's budget is 60 000 characters for the whole prompt (instructions, frame
 * and request included), and a call over it fails. The pages get less than that, so what is handed over always fits.
 */
export const MAX_SOURCE_CHARS = 40_000;
/** The need comes first and keeps the most: it is what the other pages are proposed from. */
const MAX_NEED_CHARS = 20_000;
const CUT = "\n[…cut: the page is longer than what Koklo reads]";

const clip = (text: string, limit: number): string =>
  text.length <= limit ? text : `${text.slice(0, Math.max(0, limit - CUT.length))}${CUT}`;

/** The texts, each cut to its share of `total` (the first gets `firstMax` at most), so that together they fit. */
export function fitSources(
  texts: readonly string[],
  total = MAX_SOURCE_CHARS,
  firstMax = MAX_NEED_CHARS,
): string[] {
  const [first, ...rest] = texts;
  if (first === undefined) return [];
  const head = clip(first, Math.min(firstMax, total));
  const share = rest.length === 0 ? 0 : Math.floor((total - head.length) / rest.length);
  return [head, ...rest.map((text) => clip(text, share))];
}

const titleOf = (ctx: OperationContext, id: IdeaPageId): string =>
  ctx.t(`idea.page.${pageMessageKey(id)}Title`);

const same = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The page a title names: its id, as the instructions ask, or its title in the person's language. */
function pageOfTitle(ctx: OperationContext, title: string): IdeaPageId | undefined {
  return IDEA_PAGE_IDS.find((id) => same(id, title) || same(titleOf(ctx, id), title));
}

/**
 * `idea.propose` (KO-205): Koklo proposes the pages the need page does not yet have. Everything that keeps the pages safe
 * is decided here, on the server, whatever the door: the need must be written (and is only data for Koklo, never
 * rewritten), only the pages that are empty and not set aside are candidates, at most four items are kept, and a card is
 * about a known page whatever its title says. Accepting a card calls `idea.updatePage` with `proposedByKoklo`.
 */
export const proposePages = defineProposal<"idea", ProposalState>({
  id: "idea",
  permission: "idea.write",
  target: "idea.updatePage",
  instructions: proposePagesInstructions,
  summary:
    "Koklo proposes the pages of the idea that are still empty (who it is for, goals, scope, competition), from the need page, at most four. The need page is never rewritten and a page that has text is never proposed again. Nothing is saved until a person accepts a card, which calls idea.updatePage for that page.",
  async prepare({ ctx }) {
    const stored = await storedPages(ctx);
    const need = stored.get(REQUIRED_PAGE)?.contentMd ?? "";
    if (need.trim() === "") {
      throw new Invalid({ key: "idea.error.needRequired", message: "The need page is empty" });
    }
    const missing = IDEA_PAGE_IDS.filter((id) => id !== REQUIRED_PAGE).flatMap((id) => {
      const page = stored.get(id);
      if (page?.dismissed) return [];
      if ((page?.contentMd ?? "").trim() !== "") return [];
      return [{ id, version: page?.version ?? null, title: titleOf(ctx, id) }];
    });
    // Koklo reads the pages as data: the need first, then what the others already say, then what is left to write.
    const written = IDEA_PAGE_IDS.filter((id) => (stored.get(id)?.contentMd ?? "").trim() !== "");
    const sources = fitSources([
      `Need page (id ${REQUIRED_PAGE}), already written:\n${need}`,
      ...written
        .filter((id) => id !== REQUIRED_PAGE)
        .map((id) => `Page ${id}, already written:\n${stored.get(id)?.contentMd ?? ""}`),
    ]);
    sources.push(`Pages still missing: ${missing.map((page) => page.id).join(", ") || "none"}`);
    return {
      state: { missing },
      sources,
      maxItems: Math.min(MAX_PROPOSED_PAGES, missing.length),
      notices: missing.length === 0 ? ["idea.propose.nothingMissing"] : [],
    };
  },
  select(items, state, ctx) {
    const kept: { key: string; title: string; body: string; why: string }[] = [];
    const dropped: { title: string; reason: string }[] = [];
    for (const item of items) {
      const id = pageOfTitle(ctx, item.title);
      const page = id ? state.missing.find((entry) => entry.id === id) : undefined;
      if (!id) {
        dropped.push({ title: item.title, reason: ctx.t("idea.propose.notAPage") });
      } else if (!page) {
        dropped.push({ title: titleOf(ctx, id), reason: ctx.t("idea.propose.notMissing") });
      } else if (kept.some((entry) => entry.key === id)) {
        dropped.push({ title: page.title, reason: ctx.t("idea.propose.duplicate") });
      } else if (item.body.trim() === "") {
        dropped.push({ title: page.title, reason: ctx.t("idea.propose.empty") });
      } else {
        kept.push({ key: id, title: page.title, body: item.body, why: item.why });
      }
    }
    return { kept, dropped };
  },
  output(item, _input, state) {
    const id = item.key ?? "";
    if (!isIdeaPageId(id)) {
      throw new Invalid({ key: "idea.error.proposalPage", message: "Not a page of the idea" });
    }
    if (item.body.trim() === "") {
      throw new Invalid({ key: "idea.error.proposalPage", message: "The page has no text" });
    }
    const page = state.missing.find((entry) => entry.id === id);
    if (!page) {
      throw new Invalid({ key: "idea.error.pageNotEmpty", message: "The page already has text" });
    }
    return {
      page: id,
      contentMd: item.body,
      baseVersion: page.version,
      proposedByKoklo: true,
    };
  },
});
