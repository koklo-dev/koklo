import { Untrusted } from "./untrusted.ts";

/**
 * Sources the agent reads for the Features deliverable (shape of `@koklo/db` `dossier-sources`, without dependency) and
 * untrusted data blocks drawn from them: the same formatting and the same truncations (B316 f) for the
 * `agent-propose` job and for `ai.proposeFeatures`. NEVER enter: identity, key, comments, other projects, drafts.
 */
export interface AgentSources {
  readonly tag: string;
  /** `update` mode: the previous version and the removed pages; `pages` then only carries the added or changed pages. */
  readonly diff?: { readonly from: string; readonly removed: readonly string[] };
  readonly pages: readonly { readonly title: string; readonly content: string }[];
  readonly synthesis: string | null;
  readonly risks: string | null;
  readonly features: readonly {
    readonly specId: string;
    readonly title: string;
    readonly criteria: readonly string[];
  }[];
}

/** Read caps: the sum stays under the prompt budget (`PROPOSAL_BUDGETS`). */
const PAGE_CHARS = 6_000;
const PAGES_CHARS = 24_000;
const SYNTHESIS_CHARS = 8_000;
const RISKS_CHARS = 6_000;
const CURRENT_CHARS = 12_000;

const clip = (text: string, max: number): string => (text.length > max ? text.slice(0, max) : text);
const oneLine = (text: string): string => text.replace(/\s+/g, " ").trim();

const pagesText = (sources: AgentSources): string =>
  clip(
    sources.pages
      .map((page) => `## ${oneLine(page.title)}\n${clip(page.content, PAGE_CHARS)}`)
      .join("\n\n"),
    PAGES_CHARS,
  );

/** `F-nnn | title` then the criteria titles, or "no criteria": never an identity or a status. */
const currentText = (sources: AgentSources): string =>
  clip(
    sources.features
      .map((feature) =>
        [
          `${feature.specId} | ${oneLine(feature.title)}`,
          ...(feature.criteria.length === 0
            ? ["  no criteria"]
            : feature.criteria.map((title) => `  - ${oneLine(title)}`)),
        ].join("\n"),
      )
      .join("\n"),
    CURRENT_CHARS,
  );

/** The frozen folder, or in `update` mode only the changes between the two versions (unchanged pages never given). */
function dossierText(sources: AgentSources): string {
  if (sources.diff === undefined) return `Frozen dossier (${sources.tag})\n${pagesText(sources)}`;
  const removed =
    sources.diff.removed.length > 0 ? `\nRemoved pages: ${sources.diff.removed.join(", ")}` : "";
  return `Changes from ${sources.diff.from} to ${sources.tag}\n${pagesText(sources)}${removed}`;
}

/** Data blocks: only the sources of "L'agent lit" and, when it exists, the user's instruction. */
export function sourceBlocks(sources: AgentSources, instruction: string | null): Untrusted[] {
  const blocks = [new Untrusted("spec-file", dossierText(sources))];
  if (sources.synthesis !== null) {
    blocks.push(
      new Untrusted("spec-file", `Synthesis\n${clip(sources.synthesis, SYNTHESIS_CHARS)}`),
    );
  }
  if (sources.risks !== null) {
    blocks.push(
      new Untrusted("spec-file", `Assumptions and risks\n${clip(sources.risks, RISKS_CHARS)}`),
    );
  }
  blocks.push(new Untrusted("spec-file", `Current specification\n${currentText(sources)}`));
  if (instruction !== null && instruction.length > 0) {
    blocks.push(new Untrusted("user-input", instruction));
  }
  return blocks;
}
