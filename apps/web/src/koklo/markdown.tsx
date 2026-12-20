import { Table, type TableColumn } from "@koklo/ui";
import { Fragment, type ReactNode } from "react";
import { keysOf } from "./groups.ts";

/**
 * What Koklo writes in a thread, as a few blocks: paragraphs, lists and tables (the rest of Markdown stays plain text).
 * It is read as data: nothing becomes HTML, a link is not made, an image is not loaded.
 */
export type Block =
  | { readonly kind: "paragraph"; readonly text: string }
  | { readonly kind: "list"; readonly ordered: boolean; readonly items: readonly string[] }
  | {
      readonly kind: "table";
      readonly header: readonly string[];
      readonly rows: readonly (readonly string[])[];
    };

const cellsOf = (line: string): string[] =>
  line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => cell.trim());

const isRule = (line: string | undefined): boolean =>
  line !== undefined && /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(line);

export function blocksOf(markdown: string): Block[] {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const blocks: Block[] = [];
  let paragraph: string[] = [];
  const flush = () => {
    if (paragraph.length > 0) blocks.push({ kind: "paragraph", text: paragraph.join("\n") });
    paragraph = [];
  };
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index] ?? "";
    if (line.includes("|") && isRule(lines[index + 1])) {
      flush();
      const header = cellsOf(line);
      const rows: string[][] = [];
      index += 2;
      while (index < lines.length && (lines[index] ?? "").includes("|")) {
        rows.push(cellsOf(lines[index] as string));
        index++;
      }
      index--;
      blocks.push({ kind: "table", header, rows });
      continue;
    }
    const bullet = /^\s*[-*]\s+(.*)$/.exec(line);
    const numbered = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    const item = bullet ?? numbered;
    if (item) {
      flush();
      const ordered = numbered !== null && bullet === null;
      const last = blocks.at(-1);
      if (last?.kind === "list" && last.ordered === ordered) {
        blocks[blocks.length - 1] = { ...last, items: [...last.items, item[1] as string] };
      } else blocks.push({ kind: "list", ordered, items: [item[1] as string] });
      continue;
    }
    if (line.trim() === "") flush();
    else paragraph.push(line);
  }
  flush();
  return blocks;
}

/** `**bold**` and `code`, nothing else. */
function inline(text: string): ReactNode {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((part, index) => {
    const key = `${index}:${part}`;
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4)
      return <strong key={key}>{part.slice(2, -2)}</strong>;
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2)
      return <code key={key}>{part.slice(1, -1)}</code>;
    return <Fragment key={key}>{part}</Fragment>;
  });
}

interface KeyedRow {
  readonly key: string;
  readonly cells: readonly string[];
}

export function KokloMarkdown({ text, tableLabel }: { text: string; tableLabel: string }) {
  const blocks = blocksOf(text);
  const blockKeys = keysOf(blocks.map((block) => `${block.kind}:${JSON.stringify(block)}`));
  return (
    <>
      {blocks.map((block, index) => {
        const key = blockKeys[index] ?? block.kind;
        if (block.kind === "paragraph") return <p key={key}>{inline(block.text)}</p>;
        if (block.kind === "list") {
          const Tag = block.ordered ? "ol" : "ul";
          const itemKeys = keysOf(block.items);
          return (
            <Tag key={key}>
              {block.items.map((item, at) => (
                <li key={itemKeys[at]}>{inline(item)}</li>
              ))}
            </Tag>
          );
        }
        // Two rows can read the same: each keeps its own key, from its text and its occurrence.
        const rowKeys = keysOf(block.rows.map((row) => row.join("|")));
        const rows: KeyedRow[] = block.rows.map((cells, at) => ({
          key: rowKeys[at] ?? `${at}`,
          cells,
        }));
        const columns: TableColumn<KeyedRow>[] = block.header.map((header, at) => ({
          id: `${at}`,
          header: inline(header),
          cell: (row) => inline(row.cells[at] ?? ""),
        }));
        return (
          <Table
            key={key}
            label={tableLabel}
            columns={columns}
            rows={rows}
            rowKey={(row) => row.key}
          />
        );
      })}
    </>
  );
}
