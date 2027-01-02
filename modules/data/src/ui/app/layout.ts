import type { DiagramBox, DiagramPoint } from "@koklo/ui";
import { cardinalityEnds } from "../../domain/tables.ts";
import type { DataDiagram } from "../../operations/diagram.ts";

/**
 * Where everything of the data diagram goes (boards DaDonnees, DaDonneesDomaine, DaDonneesNoms), in the drawing's
 * pixels. Pure: the same diagram always gives the same drawing. The domains are zones in masonry columns, each table a
 * card with its fields, and each link leaves from the row of the field that holds it to the key of the table it cites,
 * in orthogonal segments that share the corridors between the columns.
 */

export type DataTable = DataDiagram["ungrouped"][number];
export type DataLinkRead = DataDiagram["links"][number];

/** `fields`: each card lists its fields; `names`: the names alone (board DaDonneesNoms). */
export type DataDetail = "fields" | "names";

export interface DataZone extends DiagramBox {
  /** The domain's id, `-` for the tables in no domain. */
  readonly id: string;
  readonly title: string;
  readonly count: number;
}

export interface DataCard extends DiagramBox {
  readonly table: DataTable;
  /** The domain it belongs to (`-` for none). */
  readonly domain: string;
  /** A table of another domain, linked to the one shown (board DaDonneesDomaine): dashed, it opens its domain. */
  readonly neighbour: boolean;
}

export interface DataWire {
  readonly id: string;
  readonly from: string;
  readonly to: string;
  readonly points: readonly DiagramPoint[];
  /** The cardinality at each end, where it is written, and how it hangs. */
  readonly ends: readonly [DataEndTag, DataEndTag];
  /** Many to many: dashed, with `n ↔ n` at its middle. */
  readonly many: DiagramPoint | null;
}

export interface DataEndTag {
  readonly text: string;
  readonly x: number;
  readonly y: number;
  readonly align: "start" | "end";
}

export interface DataDrawing {
  readonly width: number;
  readonly height: number;
  readonly zones: readonly DataZone[];
  readonly cards: readonly DataCard[];
  readonly wires: readonly DataWire[];
}

export const CARD_WIDTH = 236;
export const ROW = 21;
const HEAD = 38;
const HEAD_NAMES = 50;
const CARD_GAP = 24;
const COLUMN_GAP = 64;
const ZONE_HEAD = 44;
const ZONE_PAD = 16;
const ZONE_GAP_X = 48;
const ZONE_GAP_Y = 40;
const MARGIN = 24;
const NEIGHBOUR = { w: 220, h: 56, gap: 28, room: 120 };
const LANE = 12;
export const NO_DOMAIN = "-";

interface Domain {
  readonly id: string;
  readonly title: string;
  readonly tables: readonly DataTable[];
}

const cardHeight = (table: DataTable, detail: DataDetail) =>
  detail === "names" ? HEAD_NAMES : HEAD + table.fields.length * ROW + 6;

/** The domains with at least one table, the tables in no domain as the last one. */
export function domainsOf(diagram: DataDiagram, ungrouped: string): Domain[] {
  return [
    ...diagram.domains.filter((domain) => domain.tables.length > 0),
    ...(diagram.ungrouped.length > 0
      ? [{ id: NO_DOMAIN, title: ungrouped, tables: diagram.ungrouped }]
      : []),
  ];
}

/** A domain's tables in 1 to 3 columns of even height, in their order (4 tables and more: 2 columns). */
function columnsOf(tables: readonly DataTable[]): DataTable[][] {
  const count = tables.length >= 9 ? 3 : tables.length >= 4 ? 2 : 1;
  const columns: DataTable[][] = Array.from({ length: count }, () => []);
  const per = Math.ceil(tables.length / count);
  tables.forEach((table, index) => {
    // In order, a column filled before the next, so that related tables stay side by side.
    columns[Math.min(count - 1, Math.floor(index / per))]?.push(table);
  });
  return columns.filter((column) => column.length > 0);
}

/** Places a domain's tables from `x`, `y` (the zone's corner): its zone and its cards. */
function placeDomain(
  domain: Domain,
  x: number,
  y: number,
  detail: DataDetail,
): { zone: DataZone; cards: DataCard[] } {
  const columns = columnsOf(domain.tables);
  const cards: DataCard[] = [];
  let bottom = y + ZONE_HEAD;
  columns.forEach((column, index) => {
    let top = y + ZONE_HEAD;
    for (const table of column) {
      const h = cardHeight(table, detail);
      cards.push({
        table,
        domain: domain.id,
        neighbour: false,
        x: x + ZONE_PAD + index * (CARD_WIDTH + COLUMN_GAP),
        y: top,
        w: CARD_WIDTH,
        h,
      });
      top += h + CARD_GAP;
    }
    bottom = Math.max(bottom, top - CARD_GAP + ZONE_PAD);
  });
  const w = columns.length * CARD_WIDTH + (columns.length - 1) * COLUMN_GAP + 2 * ZONE_PAD;
  return {
    zone: {
      id: domain.id,
      title: domain.title,
      count: domain.tables.length,
      x,
      y,
      w,
      h: bottom - y,
    },
    cards,
  };
}

/** The whole base: the domains in masonry columns, each in the column whose bottom is highest. */
function placeAll(domains: readonly Domain[], detail: DataDetail) {
  const columnCount =
    domains.length <= 2 ? domains.length : Math.min(4, Math.ceil(domains.length / 2));
  const placed = domains.map((domain) => placeDomain(domain, 0, 0, detail));
  const columns: number[][] = Array.from({ length: Math.max(1, columnCount) }, () => []);
  const bottoms = columns.map(() => 0);
  placed.forEach((item, index) => {
    const column = bottoms.indexOf(Math.min(...bottoms));
    columns[column]?.push(index);
    bottoms[column] = (bottoms[column] ?? 0) + item.zone.h + ZONE_GAP_Y;
  });
  const zones: DataZone[] = [];
  const cards: DataCard[] = [];
  let x = MARGIN;
  for (const column of columns) {
    let y = MARGIN;
    let widest = 0;
    for (const index of column) {
      const domain = domains[index] as Domain;
      const { zone, cards: mine } = placeDomain(domain, x, y, detail);
      zones.push(zone);
      cards.push(...mine);
      y += zone.h + ZONE_GAP_Y;
      widest = Math.max(widest, zone.w);
    }
    x += widest + ZONE_GAP_X;
  }
  return { zones, cards };
}

/**
 * One domain in the middle, and the tables of other domains it is linked to around it, dashed (board
 * DaDonneesDomaine): on the left those whose domain comes before it in the whole base, on the right the others.
 */
function placeDomainAlone(
  domains: readonly Domain[],
  focus: Domain,
  links: readonly DataLinkRead[],
  detail: DataDetail,
) {
  const whole = placeAll(domains, detail);
  const zoneX = (id: string) => whole.zones.find((zone) => zone.id === id)?.x ?? 0;
  const mine = new Set(focus.tables.map((table) => table.id));
  const domainOf = new Map(
    domains.flatMap((domain) => domain.tables.map((table) => [table.id, domain] as const)),
  );
  const left: DataTable[] = [];
  const right: DataTable[] = [];
  for (const link of links) {
    const [inside, outside] = mine.has(link.from) ? [link.from, link.to] : [link.to, link.from];
    if (!mine.has(inside) || mine.has(outside)) continue;
    const other = domainOf.get(outside);
    const table = other?.tables.find((item) => item.id === outside);
    if (!other || !table || left.includes(table) || right.includes(table)) continue;
    (zoneX(other.id) < zoneX(focus.id) ? left : right).push(table);
  }
  const x0 = left.length > 0 ? MARGIN + NEIGHBOUR.w + NEIGHBOUR.room : MARGIN;
  const { zone, cards } = placeDomain(focus, x0, MARGIN, detail);
  const stack = (list: readonly DataTable[], x: number) => {
    const total = list.length * NEIGHBOUR.h + (list.length - 1) * NEIGHBOUR.gap;
    let y = Math.max(MARGIN + ZONE_HEAD, MARGIN + zone.h / 2 - total / 2);
    for (const table of list) {
      cards.push({
        table,
        domain: domainOf.get(table.id)?.id ?? NO_DOMAIN,
        neighbour: true,
        x,
        y,
        w: NEIGHBOUR.w,
        h: NEIGHBOUR.h,
      });
      y += NEIGHBOUR.h + NEIGHBOUR.gap;
    }
  };
  stack(left, MARGIN);
  stack(right, x0 + zone.w + NEIGHBOUR.room);
  return { zones: [zone], cards };
}

/** The y of a field's row on a card (its middle); a card without its fields is joined at its middle. */
function rowY(card: DataCard, field: string | null, detail: DataDetail): number {
  if (card.neighbour || detail === "names") return card.y + card.h / 2;
  const index = field === null ? -1 : card.table.fields.findIndex((item) => item.name === field);
  if (index === -1) {
    const key = card.table.fields.findIndex((item) => item.primary);
    return card.y + HEAD + Math.max(0, key) * ROW + ROW / 2;
  }
  return card.y + HEAD + index * ROW + ROW / 2;
}

/** The corridor a link runs in: between two columns (`c`), or along the right of one (`r`). */
function corridorOf(a: DiagramBox, b: DiagramBox): string {
  if (a.x + a.w + 20 <= b.x) return `c${Math.round(a.x + a.w)}-${Math.round(b.x)}`;
  if (b.x + b.w + 20 <= a.x) return `c${Math.round(b.x + b.w)}-${Math.round(a.x)}`;
  return `r${Math.round(Math.max(a.x + a.w, b.x + b.w))}`;
}

function wiresOf(
  cards: readonly DataCard[],
  links: readonly DataLinkRead[],
  detail: DataDetail,
): DataWire[] {
  const cardOf = new Map(cards.map((card) => [card.table.id, card]));
  const shown = links.filter(
    (link) => cardOf.has(link.from) && cardOf.has(link.to) && link.from !== link.to,
  );
  const totals = new Map<string, number>();
  for (const link of shown) {
    const key = corridorOf(cardOf.get(link.from) as DataCard, cardOf.get(link.to) as DataCard);
    totals.set(key, (totals.get(key) ?? 0) + 1);
  }
  const used = new Map<string, number>();
  return shown.map((link, index) => {
    const a = cardOf.get(link.from) as DataCard;
    const b = cardOf.get(link.to) as DataCard;
    const many = link.cardinality === "n-n";
    const ya = rowY(a, many ? null : link.field, detail);
    const yb = rowY(b, null, detail);
    const key = corridorOf(a, b);
    const total = totals.get(key) ?? 1;
    const lane = used.get(key) ?? 0;
    used.set(key, lane + 1);
    const offset = (lane - (total - 1) / 2) * LANE;
    const [fromEnd, toEnd] = cardinalityEnds(link);
    let points: DiagramPoint[];
    let ends: [DataEndTag, DataEndTag];
    if (key.startsWith("c")) {
      const rightward = a.x < b.x;
      const xa = rightward ? a.x + a.w : a.x;
      const xb = rightward ? b.x : b.x + b.w;
      const middle = (xa + xb) / 2 + offset;
      points =
        Math.abs(ya - yb) < 1
          ? [
              [xa, ya],
              [xb, yb],
            ]
          : [
              [xa, ya],
              [middle, ya],
              [middle, yb],
              [xb, yb],
            ];
      const side = rightward ? 1 : -1;
      ends = [
        { text: fromEnd, x: xa + side * 6, y: ya - 18, align: side < 0 ? "end" : "start" },
        { text: toEnd, x: xb - side * 6, y: yb - 18, align: side > 0 ? "end" : "start" },
      ];
    } else {
      const x =
        Math.max(a.x + a.w, b.x + b.w) + 14 + Math.max(0, offset + (LANE * (total - 1)) / 2);
      points = [
        [a.x + a.w, ya],
        [x, ya],
        [x, yb],
        [b.x + b.w, yb],
      ];
      ends = [
        { text: fromEnd, x: a.x + a.w + 4, y: ya - 18, align: "start" },
        { text: toEnd, x: b.x + b.w + 4, y: yb - 18, align: "start" },
      ];
    }
    const middle: DiagramPoint | null = many
      ? points.length === 2
        ? [((points[0]?.[0] ?? 0) + (points[1]?.[0] ?? 0)) / 2, ya]
        : [points[1]?.[0] ?? 0, ((points[1]?.[1] ?? 0) + (points[2]?.[1] ?? 0)) / 2]
      : null;
    return {
      id: `${link.from}.${link.field ?? "*"}>${link.to}#${index}`,
      from: link.from,
      to: link.to,
      points,
      ends,
      many: middle,
    };
  });
}

/** The drawing of the whole base, or of one domain with its neighbours, at a level of detail. Pure. */
export function layoutData(
  diagram: DataDiagram,
  options: {
    readonly detail: DataDetail;
    readonly domain?: string | undefined;
    readonly ungrouped: string;
  },
): DataDrawing {
  const domains = domainsOf(diagram, options.ungrouped);
  const focus = options.domain ? domains.find((domain) => domain.id === options.domain) : undefined;
  const { zones, cards } = focus
    ? placeDomainAlone(domains, focus, diagram.links, options.detail)
    : placeAll(domains, options.detail);
  const wires = wiresOf(cards, diagram.links, options.detail);
  let width = 100;
  let height = 100;
  for (const box of [...zones, ...cards]) {
    width = Math.max(width, box.x + box.w + MARGIN + 16);
    height = Math.max(height, box.y + box.h + MARGIN + 16);
  }
  for (const wire of wires) {
    for (const [x] of wire.points) width = Math.max(width, x + 40);
  }
  return { width, height, zones, cards, wires };
}
