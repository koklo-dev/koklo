/**
 * A screen's mockup at a version (KO-810): the operations read through here the mockup a version holds, the screen's
 * own (`design/mockups/S-14.yaml`) or the one drawn for a later version (`design/mockups/v0.2.0/S-14.yaml`), with its
 * documents. See `domain/versions.ts`.
 */
import { type KitSpecItem, type OperationContext, z } from "@koklo/kit";
import type { MockupData } from "./save.ts";
import { DOCUMENT_KIND, MOCKUP_KIND } from "./spec.ts";
import { drawnForOf, mockupKeyOf, mockupVersionAt } from "./versions.ts";

/** A version of the project, as the Design names them (`0.2.0`, or `v0.2.0`), given without its `v`. */
export const VersionId = z
  .string()
  .trim()
  .regex(/^v?\d+\.\d+\.\d+$/, "A version number such as 0.2.0")
  .transform((value) => value.replace(/^v/, ""));

export interface MockupAt {
  /** The mockup's spec element; undefined while the screen is not drawn at that version. */
  readonly item: KitSpecItem | undefined;
  readonly data: MockupData | undefined;
  /** The version it is drawn for; null: the screen's own mockup. */
  readonly evolution: string | null;
  /** Its documents, by support. */
  readonly documents: ReadonlyMap<string, KitSpecItem>;
}

/**
 * The mockup of `screen` a version holds (`versionId`; left out, the screen's own), with its documents. Reads the
 * versions and the mockups once; `spec` lets a caller that already listed them pass them.
 */
export async function mockupAt(
  ctx: OperationContext,
  screen: string,
  versionId?: string | null,
  spec?: { readonly mockups: readonly KitSpecItem[]; readonly documents?: readonly KitSpecItem[] },
): Promise<MockupAt> {
  const mockups = spec?.mockups ?? (await ctx.spec.list(MOCKUP_KIND));
  const drawnFor = drawnForOf(
    mockups.map((item) => item.key),
    screen,
  );
  const evolution =
    versionId && drawnFor.length > 0
      ? mockupVersionAt(await ctx.spec.versions(), drawnFor, versionId)
      : null;
  const key = mockupKeyOf(screen, evolution);
  const item = mockups.find((one) => one.key === key);
  if (!item) return { item, data: undefined, evolution, documents: new Map() };
  const all = spec?.documents ?? (await ctx.spec.list(DOCUMENT_KIND));
  const documents = new Map(
    all
      .filter((one) => one.key.startsWith(`${key}/`))
      .map((one) => [one.key.slice(key.length + 1), one] as const),
  );
  return { item, data: item.data as unknown as MockupData, evolution, documents };
}
