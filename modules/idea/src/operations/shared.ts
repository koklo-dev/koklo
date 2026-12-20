import { Conflict, type OperationContext, z } from "@koklo/kit";
import {
  IDEA_PAGE_IDS,
  IDEA_PAGE_KIND,
  IDEA_VERSION_KIND,
  type IdeaPageId,
  PAGE_FILE_TITLES,
} from "../domain/pages.ts";

/** A page as the operations give it. */
export const PageOut = z.object({
  id: z.enum(IDEA_PAGE_IDS),
  required: z.boolean(),
  status: z.enum(["empty", "draft", "review", "stable"]),
  contentMd: z.string(),
  dismissed: z.boolean(),
  version: z.number().int().nullable(),
});

/** What a stored page must have for the module to read it; the rest of its data is kept as is when it is saved. */
const Stored = z.object({
  status: z.enum(["empty", "draft", "review", "stable"]),
  contentMd: z.string(),
  dismissed: z.boolean().optional(),
});

export interface StoredIdeaPage {
  readonly version: number;
  /** The element's data as the spec holds it, to be written back with only what changed. */
  readonly data: Readonly<Record<string, unknown>>;
  readonly status: z.infer<typeof Stored>["status"];
  readonly contentMd: string;
  readonly dismissed: boolean;
}

/** The stored pages by id; an element the module cannot read is left out, as if the page had never been written. */
export async function storedPages(ctx: OperationContext): Promise<Map<string, StoredIdeaPage>> {
  const found = new Map<string, StoredIdeaPage>();
  for (const item of await ctx.spec.list(IDEA_PAGE_KIND)) {
    const page = Stored.safeParse(item.data);
    if (!page.success) continue;
    found.set(item.key, {
      version: item.version,
      data: item.data,
      status: page.data.status,
      contentMd: page.data.contentMd,
      dismissed: page.data.dismissed === true,
    });
  }
  return found;
}

/** The data of a page nobody wrote yet: the template page the project's creation lays out in the index. */
export function templateData(id: IdeaPageId): Record<string, unknown> {
  return {
    id,
    title: PAGE_FILE_TITLES[id],
    status: "empty",
    required: id === IDEA_PAGE_IDS[0],
    origin: "template",
    updatedAt: today(),
    contributors: [],
    contentMd: "",
  };
}

export const today = (): string => new Date().toISOString().slice(0, 10);

/**
 * Creates a page nobody had written when the person looked. Someone creating it at the same moment is a save that came
 * in meanwhile, like any other: the page is read again for the version they left.
 */
export async function createPage(
  ctx: OperationContext,
  data: Record<string, unknown>,
): Promise<{ version: number }> {
  try {
    return await ctx.spec.write({ op: "create", kind: IDEA_PAGE_KIND, data });
  } catch (error) {
    if (!(error instanceof Conflict) || error.messageKey !== "kit.error.alreadyExists") throw error;
    const theirs = (await storedPages(ctx)).get(String(data.id));
    throw editedMeanwhile(theirs?.version ?? 1);
  }
}

/** The version another save left: what the person sees to choose between the two texts. */
export const editedMeanwhile = (version: number): Conflict =>
  new Conflict({ key: "kit.error.editedMeanwhile", params: { version } });

/** A frozen version of the idea, as `idea.publish` wrote it. */
const StoredVersion = z.object({
  number: z.number().int(),
  publishedAt: z.string(),
  pages: z.array(z.object({ id: z.string(), version: z.number().int(), contentMd: z.string() })),
});
export type StoredIdeaVersion = z.infer<typeof StoredVersion>;

/** The latest frozen version of the idea, or undefined while it was never published. */
export async function latestVersion(ctx: OperationContext): Promise<StoredIdeaVersion | undefined> {
  const versions = (await ctx.spec.list(IDEA_VERSION_KIND)).flatMap((item) => {
    const parsed = StoredVersion.safeParse(item.data);
    return parsed.success ? [parsed.data] : [];
  });
  return versions.sort((a, b) => b.number - a.number)[0];
}
