import { mkdir, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import type { RelayConfig } from "./relay.ts";

export const SCREEN_ID = /^S-\d{2,4}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A refusal or a mistake `koklo design pull` and `push` explain in a sentence (no stack trace). */
export class DesignError extends Error {
  override readonly name = "DesignError";
}

/** What `koklo design pull` reads of `design.brief` to write the readable brief; the JSON keeps all of it. */
interface BriefView {
  readonly screen: {
    readonly id: string;
    readonly title: string;
    readonly purpose: string;
    readonly journey: { readonly title: string } | null;
    readonly state: string;
    readonly plannedFor: string | null;
    readonly at: string | null;
  };
  readonly mockup: {
    readonly state: string;
    readonly supports: readonly string[];
    /** The current revision and each support's HTML (KO-804); absent from a Koklo before it. */
    readonly revision?: number | null;
    readonly documents?: readonly { readonly support: string; readonly html: string }[];
  };
  readonly components: readonly {
    readonly name: string;
    readonly role: string | null;
    readonly inSystem: boolean;
  }[];
  readonly system: { readonly revision: number; readonly state: string } | null;
  readonly texts: readonly string[];
  readonly states: readonly string[];
  readonly data: {
    readonly fields: readonly string[];
    /** `data` where the fields were read from the Data deliverable (KO-1311); `screen` (or absent) otherwise. */
    readonly from?: string;
    readonly typed?: readonly {
      readonly name: string;
      readonly table: string;
      readonly field: string;
      readonly type: string;
      readonly required: boolean;
      readonly reference: string | null;
      readonly note: string | null;
    }[];
    readonly missing?: readonly string[];
  };
  /** The operations of the API the screen calls (KO-1311); absent from a Koklo before it. */
  readonly operations?: readonly {
    readonly id: string;
    readonly title: string;
    readonly call: string | null;
    readonly who: string;
  }[];
  readonly features: readonly {
    readonly id: string;
    readonly title: string | null;
    readonly criteria: number | null;
  }[];
  readonly criteria: number | null;
  readonly notes: readonly { readonly support: string; readonly text: string }[];
  /** How to draw the mockup (KO-804), in English; null where the Mockups app is off. */
  readonly instructions?: string | null;
  readonly command: string;
  readonly driftLimit: number;
}

export interface PullOptions {
  /** `S-04`. */
  readonly screen: string;
  /** The project's id or exact name; left out, the person's only project. */
  readonly project?: string;
  /** The folder `.koklo/screens/<S-nn>/` is written under: the repository's root. */
  readonly root: string;
}

export const textOf = (result: CallToolResult) =>
  result.content
    .flatMap((part) => (part.type === "text" ? [part.text] : []))
    .join("\n")
    .trim();

/** A tool's answer as JSON, or the refusal in the person's words (a missing permission, an unknown screen…). */
export function answerOf(result: CallToolResult): unknown {
  if (result.isError) throw new DesignError(textOf(result) || "Koklo refused the request.");
  return result.structuredContent ?? JSON.parse(textOf(result) || "null");
}

const plural = (count: number, one: string, other: string) =>
  `${count} ${count === 1 ? one : other}`;

/**
 * `## Data shown`: the sheet's names, each with the Data field it is and its type where the brief read them from the
 * Data deliverable (KO-1311: `Créneau.début` → `creneaux.debut`: timestamp, required), a name Data does not hold said.
 */
function dataLines(data: BriefView["data"]): string[] {
  if (data.from !== "data" || data.fields.length === 0) {
    return data.fields.length > 0 ? data.fields.map((field) => `- ${field}`) : ["_Not said yet._"];
  }
  return [
    "From the Data deliverable, typed:",
    "",
    ...data.fields.map((name) => {
      const typed = (data.typed ?? []).filter((field) => field.name === name);
      if (typed.length === 0)
        return `- ${name} — not in the Data deliverable: ask before adding it`;
      const fields = typed.map(
        (field) =>
          `\`${field.table}.${field.field}\`: ${field.type}${
            field.reference ? ` → ${field.reference}` : ""
          }${field.required ? ", required" : ", optional"}${field.note ? ` (${field.note})` : ""}`,
      );
      return `- ${name} → ${fields.join("; ")}`;
    }),
  ];
}

/**
 * `## Operations it calls` (KO-1311): the operations of the API the screen's features call, where the Technical module
 * gives them; nothing where it does not.
 */
function operationLines(operations: BriefView["operations"]): string[] {
  if (!operations || operations.length === 0) return [];
  return [
    "## Operations it calls",
    "",
    "Call these operations of the API, and only these, for what the screen reads and writes; `technical.contract` (the MCP tool technical_contract) gives each one's contract, generated from its sheet with its zod input and output.",
    "",
    ...operations.map(
      (operation) =>
        `- \`${operation.id}\`${operation.call ? ` · \`${operation.call}\`` : ""} · ${operation.title}${
          operation.who ? ` (${operation.who})` : ""
        }`,
    ),
    "",
  ];
}

/** `brief.md`: the same brief, for a person or an agent reading the repository. */
export function briefMarkdown(brief: BriefView): string {
  const { screen } = brief;
  const list = (items: readonly string[]) =>
    items.length > 0 ? items.map((item) => `- ${item}`).join("\n") : "_Not said yet._";
  const lines = [
    `# ${screen.id} · ${screen.title}`,
    "",
    ...(screen.purpose ? [screen.purpose, ""] : []),
    `- Journey: ${screen.journey?.title ?? "none"}`,
    `- Planned for: ${screen.plannedFor ? `v${screen.plannedFor}` : "later"}${
      screen.at ? ` (as in v${screen.at})` : ""
    }`,
    `- State: ${screen.state}`,
    `- Design system: ${
      brief.system ? `revision ${brief.system.revision} (${brief.system.state})` : "none yet"
    }`,
    "",
    "## Mockup",
    "",
    `${
      brief.mockup.state === "not_drawn"
        ? "Not drawn yet"
        : brief.mockup.revision
          ? `Drawn, version ${brief.mockup.revision}`
          : brief.mockup.state
    }${brief.mockup.supports.length > 0 ? ` · supports: ${brief.mockup.supports.join(", ")}` : ""}`,
    ...((brief.mockup.documents ?? []).length > 0
      ? [
          "",
          `The current HTML is beside this file: ${(brief.mockup.documents ?? [])
            .map((document) => `${document.support}.html`)
            .join(", ")}.`,
        ]
      : []),
    "",
    "## Design system components",
    "",
    list(
      brief.components.map(
        (component) =>
          `${component.name}${component.role ? ` — ${component.role}` : ""}${
            component.inSystem ? "" : " (not in the design system yet)"
          }`,
      ),
    ),
    "",
    "## Exact texts",
    "",
    brief.texts.length > 0
      ? brief.texts.map((text, index) => `${index + 1}. “${text}”`).join("\n")
      : "_Not said yet._",
    "",
    "## States to code",
    "",
    list(brief.states),
    "",
    "## Data shown",
    "",
    ...dataLines(brief.data),
    "",
    ...operationLines(brief.operations),
    "## Features",
    "",
    list(
      brief.features.map(
        (feature) =>
          `${feature.id}${feature.title ? ` · ${feature.title}` : ""}${
            feature.criteria === null
              ? ""
              : ` · ${plural(feature.criteria, "criterion", "criteria")}`
          }`,
      ),
    ),
    ...(brief.criteria === null || brief.features.length === 0
      ? []
      : ["", `Total: ${plural(brief.criteria, "criterion", "criteria")}`]),
    "",
    "## Per support",
    "",
    list(brief.notes.map((note) => `${note.support}: ${note.text}`)),
    "",
    "---",
    "",
    `At the pull request, a drift of more than ${brief.driftLimit} px from this screen blocks.`,
    `Pulled with \`${brief.command}\`; brief.json holds the same brief as data.${
      brief.instructions ? " instructions.md says how to draw the mockup." : ""
    }`,
    "",
  ];
  return lines.join("\n");
}

/** The project the brief is read from: the id given, the project of that exact name, or the person's only one. */
export async function projectOf(client: Client, asked: string | undefined): Promise<string> {
  if (asked && UUID.test(asked)) return asked;
  const projects = answerOf(
    (await client.callTool({ name: "projects_list", arguments: {} })) as CallToolResult,
  ) as { id: string; name: string }[];
  if (asked) {
    const named = projects.filter(
      (project) => project.name.toLocaleLowerCase() === asked.toLocaleLowerCase(),
    );
    if (named.length === 1 && named[0]) return named[0].id;
  } else if (projects.length === 1 && projects[0]) return projects[0].id;
  const names = projects.map((project) => `  ${project.id}  ${project.name}`).join("\n");
  throw new DesignError(
    asked
      ? `No single project named ${asked}. Your projects:\n${names}`
      : `Say which project with --project <id or name> (or KOKLO_PROJECT). Your projects:\n${names}`,
  );
}

/** The MCP client on Koklo's door, with the person's token (`koklo mcp`'s relay settings). */
export async function connect(config: RelayConfig): Promise<Client> {
  const client = new Client({ name: "koklo-cli", version: "0.0.0" });
  await client.connect(
    new StreamableHTTPClientTransport(config.url, {
      requestInit: { headers: { authorization: `Bearer ${config.token}` } },
    }),
  );
  return client;
}

/** `S-04` from what the person typed, or a sentence saying what a screen number is. */
export function screenIdOf(typed: string): string {
  const screen = typed.trim().toUpperCase();
  if (!SCREEN_ID.test(screen)) {
    throw new DesignError(`${typed} is not a screen number: give one such as S-04.`);
  }
  return screen;
}

/**
 * `koklo design pull S-04` (KO-709): reads the screen's sheet through Koklo's MCP door (`design.brief`), with the
 * person's token and so their rights, and writes it in `.koklo/screens/S-04/` as `brief.json` (the data) and
 * `brief.md` (readable); since KO-804 also `instructions.md` (how to draw the mockup) and the current mockup's HTML,
 * one `<support>.html` per support drawn, which `koklo design push S-04` sends back. A token without `design.read` is
 * refused by Koklo and nothing is written.
 */
export async function designPull(
  config: RelayConfig,
  options: PullOptions,
): Promise<{ readonly files: readonly string[] }> {
  const screen = screenIdOf(options.screen);
  const client = await connect(config);
  try {
    const projectId = await projectOf(client, options.project);
    const brief = answerOf(
      (await client.callTool({
        name: "design_brief",
        arguments: { projectId, screenId: screen },
      })) as CallToolResult,
    ) as BriefView;
    const folder = join(options.root, ".koklo", "screens", brief.screen.id);
    await mkdir(folder, { recursive: true });
    const json = join(folder, "brief.json");
    const markdown = join(folder, "brief.md");
    await writeFile(json, `${JSON.stringify(brief, null, 2)}\n`);
    await writeFile(markdown, briefMarkdown(brief));
    const files = [json, markdown];
    if (brief.instructions) {
      const instructions = join(folder, "instructions.md");
      await writeFile(instructions, brief.instructions);
      files.push(instructions);
    }
    for (const document of brief.mockup.documents ?? []) {
      if (!/^(phone|desktop|tablet)$/.test(document.support)) continue;
      const html = join(folder, `${document.support}.html`);
      await writeFile(html, document.html);
      files.push(html);
    }
    return { files: files.map((file) => relative(options.root, file)) };
  } finally {
    await client.close();
  }
}
