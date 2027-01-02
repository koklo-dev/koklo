import type { DiagramBox, DiagramPoint } from "@koklo/ui";
import type { ArchitectureSchema } from "../../operations/schema.ts";

/**
 * Where everything of the architecture schema goes (board DaArchi), in the drawing's pixels. Pure. The layers are
 * bands top to bottom; each component sits in its band, ordered so that it stands near the components it talks to in
 * the band above; each link leaves from a side of its component, the links of one side spread along it, and the links
 * between two bands share the corridor between them in lanes 12 px apart.
 */

export type SchemaComponent = ArchitectureSchema["ungrouped"][number];

export interface SchemaBand {
  readonly id: string;
  readonly title: string;
  readonly y: number;
  readonly h: number;
}

export interface SchemaNode extends DiagramBox {
  readonly component: SchemaComponent;
  readonly band: string;
}

export interface SchemaWire {
  readonly id: string;
  readonly from: string;
  readonly to: string;
  readonly label: string;
  readonly async: boolean;
  readonly points: readonly DiagramPoint[];
  /** Where its label goes, and how it hangs. */
  readonly tag: { readonly x: number; readonly y: number; readonly align: "start" | "center" };
}

export interface SchemaDrawing {
  readonly width: number;
  readonly height: number;
  readonly bands: readonly SchemaBand[];
  readonly nodes: readonly SchemaNode[];
  readonly wires: readonly SchemaWire[];
}

const BAND = 150;
const MIN_WIDTH = 1264;
const NODE = { w: 220, h: 72 };
const PERSON = { w: 160, h: 52 };
const GAP = 60;
const SIDE = 140;
const LANE = 12;

const sizeOf = (component: SchemaComponent) => (component.kind === "person" ? PERSON : NODE);

/** The bands with their components, the components in no layer as a last band. */
function bandsOf(schema: ArchitectureSchema, noLayer: string) {
  return [
    ...schema.layers,
    ...(schema.ungrouped.length > 0
      ? [{ id: "-", title: noLayer, description: "", components: schema.ungrouped }]
      : []),
  ];
}

/** Orders each band by the mean place of its neighbours in the bands already placed (one pass, top to bottom). */
function ordered(
  bands: ReturnType<typeof bandsOf>,
  links: ArchitectureSchema["links"],
): SchemaComponent[][] {
  const rank = new Map<string, number>();
  return bands.map((band) => {
    const scored = band.components.map((component, index) => {
      const around = links
        .flatMap((link) =>
          link.from === component.id ? [link.to] : link.to === component.id ? [link.from] : [],
        )
        .map((other) => rank.get(other))
        .filter((value): value is number => value !== undefined);
      const score =
        around.length > 0 ? around.reduce((sum, value) => sum + value, 0) / around.length : index;
      return { component, score, index };
    });
    scored.sort((a, b) => a.score - b.score || a.index - b.index);
    const count = scored.length;
    scored.forEach((item, index) => {
      rank.set(item.component.id, count <= 1 ? 0.5 : index / (count - 1));
    });
    return scored.map((item) => item.component);
  });
}

type Side = "t" | "b" | "l" | "r";

/** The schema drawn: its bands, its components and its links. Pure. */
export function layoutSchema(
  schema: ArchitectureSchema,
  options: { readonly noLayer: string },
): SchemaDrawing {
  const bands = bandsOf(schema, options.noLayer);
  const rows = ordered(bands, schema.links);
  const rowWidth = (row: readonly SchemaComponent[]) =>
    row.reduce((sum, component) => sum + sizeOf(component).w, 0) +
    Math.max(0, row.length - 1) * GAP;
  const width = Math.max(MIN_WIDTH, ...rows.map((row) => rowWidth(row) + 2 * SIDE));
  const placedBands: SchemaBand[] = bands.map((band, index) => ({
    id: band.id,
    title: band.title,
    y: 24 + index * BAND,
    h: BAND,
  }));
  const nodes: SchemaNode[] = [];
  rows.forEach((row, index) => {
    const band = placedBands[index] as SchemaBand;
    // Spread evenly across the drawing, each in the middle of its slot.
    const slot = (width - 2 * SIDE) / Math.max(1, row.length);
    row.forEach((component, at) => {
      const size = sizeOf(component);
      nodes.push({
        component,
        band: band.id,
        x: Math.round(SIDE + slot * at + slot / 2 - size.w / 2),
        y: Math.round(band.y + (component.kind === "person" ? 49 : 39)),
        ...size,
      });
    });
  });
  const wires = wiresOf(nodes, schema.links);
  const height = 24 + placedBands.length * BAND + 24;
  return { width, height, bands: placedBands, nodes, wires };
}

function wiresOf(nodes: readonly SchemaNode[], links: ArchitectureSchema["links"]): SchemaWire[] {
  const nodeOf = new Map(nodes.map((node) => [node.component.id, node]));
  const shown = links.filter(
    (link) => nodeOf.has(link.from) && nodeOf.has(link.to) && link.from !== link.to,
  );
  const sides = shown.map((link): [Side, Side] => {
    const a = nodeOf.get(link.from) as SchemaNode;
    const b = nodeOf.get(link.to) as SchemaNode;
    if (a.y + a.h <= b.y) return ["b", "t"];
    if (b.y + b.h <= a.y) return ["t", "b"];
    return a.x < b.x ? ["r", "l"] : ["l", "r"];
  });
  // Each side's links, ordered by where their other end is, spread along it.
  const onSide = new Map<string, { index: number; other: SchemaNode }[]>();
  shown.forEach((link, index) => {
    const [from, to] = sides[index] as [Side, Side];
    for (const [id, side, other] of [
      [link.from, from, link.to],
      [link.to, to, link.from],
    ] as const) {
      const key = `${id}/${side}`;
      onSide.set(key, [
        ...(onSide.get(key) ?? []),
        { index, other: nodeOf.get(other) as SchemaNode },
      ]);
    }
  });
  const anchor = (node: SchemaNode, side: Side, index: number): DiagramPoint => {
    const list = [...(onSide.get(`${node.component.id}/${side}`) ?? [])].sort((p, q) =>
      side === "t" || side === "b"
        ? p.other.x + p.other.w / 2 - (q.other.x + q.other.w / 2)
        : p.other.y + p.other.h / 2 - (q.other.y + q.other.h / 2),
    );
    const at = list.findIndex((item) => item.index === index);
    const share = (at + 1) / (list.length + 1);
    if (side === "t") return [node.x + node.w * share, node.y];
    if (side === "b") return [node.x + node.w * share, node.y + node.h];
    if (side === "l") return [node.x, node.y + node.h * share];
    return [node.x + node.w, node.y + node.h * share];
  };
  const corridor = (y1: number, y2: number) =>
    `g${Math.round(Math.min(y1, y2))}-${Math.round(Math.max(y1, y2))}`;
  const ends = shown.map((link, index) => {
    const [from, to] = sides[index] as [Side, Side];
    return [
      anchor(nodeOf.get(link.from) as SchemaNode, from, index),
      anchor(nodeOf.get(link.to) as SchemaNode, to, index),
    ] as const;
  });
  const totals = new Map<string, number>();
  ends.forEach(([p, q], index) => {
    const [from] = sides[index] as [Side, Side];
    if ((from === "t" || from === "b") && Math.abs(p[0] - q[0]) > 2) {
      const key = corridor(p[1], q[1]);
      totals.set(key, (totals.get(key) ?? 0) + 1);
    }
  });
  const used = new Map<string, number>();
  return shown.map((link, index) => {
    const [from] = sides[index] as [Side, Side];
    const [p, q] = ends[index] as readonly [DiagramPoint, DiagramPoint];
    let points: DiagramPoint[];
    let tag: SchemaWire["tag"];
    if (from === "t" || from === "b") {
      if (Math.abs(p[0] - q[0]) <= 2) {
        points = [p, [p[0], q[1]]];
        tag = { x: p[0] + 8, y: (p[1] + q[1]) / 2 - 8, align: "start" };
      } else {
        const key = corridor(p[1], q[1]);
        const total = totals.get(key) ?? 1;
        const lane = used.get(key) ?? 0;
        used.set(key, lane + 1);
        const y = (p[1] + q[1]) / 2 + (lane - (total - 1) / 2) * LANE;
        points = [p, [p[0], y], [q[0], y], q];
        tag = { x: p[0] + 8, y: (p[1] + y) / 2 - 8, align: "start" };
      }
    } else {
      points = [p, q];
      tag = { x: (p[0] + q[0]) / 2, y: p[1] - 22, align: "center" };
    }
    return {
      id: `${link.from}>${link.to}#${index}`,
      from: link.from,
      to: link.to,
      label: link.label,
      async: link.async,
      points,
      tag,
    };
  });
}

/** A step of a flow as the sequence draws it. */
export interface SequenceStep {
  readonly from: string;
  readonly to: string;
  readonly label: string;
  readonly async?: boolean;
  readonly reply?: boolean;
  readonly branch?: string;
}

export interface SequenceDrawing {
  readonly width: number;
  readonly height: number;
  /** The participants, left to right: their id and the middle of their lifeline. */
  readonly lanes: readonly { readonly id: string; readonly x: number }[];
  readonly top: number;
  readonly bottom: number;
  readonly messages: readonly {
    readonly number: number;
    readonly from: number;
    readonly to: number;
    readonly y: number;
    readonly label: string;
    readonly dashed: boolean;
  }[];
  /** The cases (`alt`): the first opens the frame, each next one a dashed line in it. */
  readonly frames: readonly {
    readonly label: string;
    readonly y: number;
    readonly first: boolean;
  }[];
  readonly frame: {
    readonly x: number;
    readonly y: number;
    readonly w: number;
    readonly h: number;
  } | null;
}

const LANE_GAP = 190;
const LANE_X0 = 110;
const HEADER = 44;
const ROW_HEIGHT = 50;

/** A flow drawn as a sequence (board DaArchiFlux): its participants, its messages, and its cases framed. Pure. */
export function layoutSequence(
  participants: readonly string[],
  steps: readonly SequenceStep[],
): SequenceDrawing {
  const top = 24;
  let y = top + HEADER + 40;
  const frames: { label: string; y: number; first: boolean }[] = [];
  let frameTop: number | null = null;
  const messages = steps.map((step, index) => {
    const before = steps[index - 1];
    if (step.branch && step.branch !== before?.branch) {
      const first = frameTop === null;
      y += first ? 34 : 30;
      if (first) frameTop = y - 44;
      frames.push({ label: step.branch, y: first ? (frameTop as number) : y - 30, first });
    }
    const message = {
      number: index + 1,
      from: participants.indexOf(step.from),
      to: participants.indexOf(step.to),
      y,
      label: step.label,
      dashed: step.reply === true || step.async === true,
    };
    y += ROW_HEIGHT;
    return message;
  });
  const bottom = y + 10;
  const width = Math.max(LANE_X0 * 2 + LANE_GAP * Math.max(0, participants.length - 1), 480);
  const lanes = participants.map((id, index) => ({ id, x: LANE_X0 + index * LANE_GAP }));
  const frame =
    frameTop === null
      ? null
      : {
          x: LANE_X0 - 90,
          y: frameTop,
          w: LANE_GAP * Math.max(0, participants.length - 1) + 180,
          h: bottom - frameTop,
        };
  return { width, height: bottom + 60, lanes, top, bottom, messages, frames, frame };
}
