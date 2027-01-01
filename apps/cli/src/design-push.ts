import { readFile } from "node:fs/promises";
import { join, relative, resolve } from "node:path";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { answerOf, connect, DesignError, projectOf, screenIdOf } from "./design-pull.ts";
import type { RelayConfig } from "./relay.ts";

export const SUPPORTS = ["phone", "desktop", "tablet"] as const;
export type Support = (typeof SUPPORTS)[number];

/** What `mockups.push` answers (KO-804): the revision saved and Koklo's check of it. */
export interface PushAnswer {
  readonly screen: string;
  readonly revision: number;
  readonly supports: readonly string[];
  readonly removed: Readonly<Partial<Record<Support, readonly string[]>>>;
  readonly previousState: string;
  readonly check: {
    readonly lines: readonly {
      readonly id: string;
      readonly status: "passed" | "warning";
      readonly detail?: string;
    }[];
  };
  readonly drawing: string | null;
}

export interface PushOptions {
  /** `S-05`. */
  readonly screen: string;
  /** The project's id or exact name; left out, the person's only project. */
  readonly project?: string;
  /** The files to send per support; left out, the ones `koklo design pull` left in `.koklo/screens/<S-nn>/`. */
  readonly files?: Readonly<Partial<Record<Support, string>>>;
  /** The page's address the desktop's browser bar shows. */
  readonly address?: string;
  /** The folder the command runs in: the repository's root. */
  readonly root: string;
}

/** The documents to send: the files named, else every `<support>.html` found in `.koklo/screens/<S-nn>/`. */
async function documentsOf(
  screen: string,
  options: PushOptions,
): Promise<{ documents: Partial<Record<Support, string>>; read: string[] }> {
  const named = Object.entries(options.files ?? {}).filter(
    (entry): entry is [Support, string] => typeof entry[1] === "string",
  );
  const folder = join(options.root, ".koklo", "screens", screen);
  const documents: Partial<Record<Support, string>> = {};
  const read: string[] = [];
  if (named.length > 0) {
    for (const [support, file] of named) {
      const path = resolve(options.root, file);
      try {
        documents[support] = await readFile(path, "utf8");
      } catch {
        throw new DesignError(`Cannot read ${file} (--${support}).`);
      }
      read.push(relative(options.root, path));
    }
    return { documents, read };
  }
  for (const support of SUPPORTS) {
    const path = join(folder, `${support}.html`);
    try {
      documents[support] = await readFile(path, "utf8");
      read.push(relative(options.root, path));
    } catch {
      // This support was not drawn here.
    }
  }
  if (read.length === 0) {
    throw new DesignError(
      `Nothing to push: write ${relative(options.root, join(folder, "phone.html"))} (or desktop.html, tablet.html), or name the files with --phone, --desktop, --tablet.`,
    );
  }
  return { documents, read };
}

/** What the person reads after a push: the revision, what the sanitizer removed, and Koklo's check line by line. */
export function pushReport(answer: PushAnswer): string {
  const lines = [
    `Pushed ${answer.screen}: version ${answer.revision} on ${answer.supports.join(", ")}. It is to review in Koklo.`,
  ];
  for (const support of SUPPORTS) {
    const removed = answer.removed[support];
    if (removed && removed.length > 0) {
      lines.push(`Removed from ${support}.html: ${removed.join(", ")}.`);
    }
  }
  lines.push("", `Koklo's check of version ${answer.revision}:`);
  for (const line of answer.check.lines) {
    lines.push(`  ${line.status === "passed" ? "✓" : "!"} ${line.detail ?? line.id}`);
  }
  const warnings = answer.check.lines.filter((line) => line.status === "warning").length;
  lines.push(
    "",
    warnings > 0
      ? `${warnings === 1 ? "One warning" : `${warnings} warnings`}: fix ${warnings === 1 ? "it" : "them"} and push again when you can. A warning does not block the review.`
      : "Everything Koklo checks passed.",
    "Whether a text is cut or overlaps another is measured when the screen shows in Koklo.",
    "",
  );
  return lines.join("\n");
}

/**
 * `koklo design push S-05` (KO-804): sends the screen's mockup, one HTML document per support, through Koklo's MCP door
 * (`mockups.push`) with the person's token and so their rights. Koklo sanitizes and saves a new revision drawn by the
 * token's agent, ends the drawing session waiting for it, and answers with Koklo's check, which the command prints. A
 * token without `design.write` is refused by Koklo and nothing is saved.
 */
export async function designPush(config: RelayConfig, options: PushOptions): Promise<PushAnswer> {
  const screen = screenIdOf(options.screen);
  const { documents } = await documentsOf(screen, options);
  const client = await connect(config);
  try {
    const projectId = await projectOf(client, options.project);
    return answerOf(
      (await client.callTool({
        name: "mockups_push",
        arguments: {
          projectId,
          screenId: screen,
          documents,
          ...(options.address ? { address: options.address } : {}),
        },
      })) as CallToolResult,
    ) as PushAnswer;
  } finally {
    await client.close();
  }
}
