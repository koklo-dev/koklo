/**
 * The supports' frames (KO-802), pure: the size a mockup's document is laid out at, the device drawn around it, and
 * the scale that fits it on the canvas, never cropped. A document is laid out at its support's width (the Design's
 * supports: 390 px for the phone, 1440 for the desktop, 768 for the tablet unless the team chose otherwise) and a
 * viewport height of its kind (a phone's 390 × 844, a desktop browser's 16:11 page, a tablet's 3:4). The frames are the
 * boards': the phone's rounded dark edge (board FinMaquettes), the browser's bar with its three dots and the page's
 * address (board FinMaquettesOrdinateur); their lines are the boards' at the boards' size, so they grow with the page.
 */
/** A support a mockup is drawn for (the Design's supports). */
export type MockupSupport = "phone" | "desktop" | "tablet";
type SupportId = MockupSupport;

/** The widths a document is laid out at when the Design says none. */
export const DEFAULT_WIDTHS: Readonly<Record<SupportId, number>> = {
  phone: 390,
  desktop: 1440,
  tablet: 768,
};

/** The viewport's height for its width. */
const HEIGHT_RATIO: Readonly<Record<SupportId, number>> = {
  phone: 844 / 390,
  desktop: 11 / 16,
  tablet: 4 / 3,
};

/** How wide the boards draw the page of each support, in board pixels: the frame's lines are the boards' at that size. */
const BOARD_PAGE_WIDTH: Readonly<Record<SupportId, number>> = {
  phone: 252,
  desktop: 598,
  tablet: 520,
};

/**
 * The room kept around the frame on the board's canvas (821 px wide), in all: the phone nearly fills it, the browser
 * stands on the desk. A narrower canvas gives the browser less room, down to the phone's at 500 px.
 */
const ROOM: Readonly<Record<SupportId, number>> = { phone: 37, desktop: 158, tablet: 37 };
const LEAST_ROOM = 37;

/** The room around a support's frame on a canvas of that width. */
export function roomOn(canvasWidth: number, support: SupportId): number {
  const full = ROOM[support];
  const share = Math.min(1, Math.max(0, (canvasWidth - 500) / 321));
  return LEAST_ROOM + (full - LEAST_ROOM) * share;
}

export interface FrameGeometry {
  readonly support: SupportId;
  /** The document's viewport, in its own CSS pixels. */
  readonly page: { readonly width: number; readonly height: number };
  /** The device's edge (phone, tablet) or the window's line (desktop), its corner radius, in page pixels. */
  readonly edge: number;
  readonly radius: number;
  /** The browser's bar (desktop only), in page pixels. */
  readonly bar: {
    readonly height: number;
    readonly line: number;
    readonly dot: number;
    readonly gap: number;
    readonly padding: number;
    readonly font: number;
  } | null;
  /** The whole frame, in page pixels. */
  readonly width: number;
  readonly height: number;
  /** The shadow under the frame, in page pixels: `0 y blur`. */
  readonly shadow: { readonly y: number; readonly blur: number };
}

export function frameGeometry(support: SupportId, width = DEFAULT_WIDTHS[support]): FrameGeometry {
  const page = { width, height: Math.round(width * HEIGHT_RATIO[support]) };
  // Page pixels per board pixel.
  const unit = width / BOARD_PAGE_WIDTH[support];
  const shadow = { y: 20 * unit, blur: 50 * unit };
  if (support === "desktop") {
    const bar = {
      height: 26 * unit,
      line: unit,
      dot: 8 * unit,
      gap: 6 * unit,
      padding: 12 * unit,
      font: 10 * unit,
    };
    const edge = unit;
    return {
      support,
      page,
      edge,
      radius: 14 * unit,
      bar,
      width: page.width + 2 * edge,
      height: page.height + bar.height + bar.line + 2 * edge,
      shadow,
    };
  }
  const edge = 9 * unit;
  return {
    support,
    page,
    edge,
    radius: (support === "phone" ? 38 : 26) * unit,
    bar: null,
    width: page.width + 2 * edge,
    height: page.height + 2 * edge,
    shadow,
  };
}

/**
 * Where a box stands on the canvas: scaled to fit with its room around it, never cropped, centred on whole pixels so
 * the dots and lines stay sharp.
 */
export function fitOn(
  canvas: { readonly width: number; readonly height: number },
  box: { readonly width: number; readonly height: number },
  room: number,
): { scale: number; left: number; top: number; width: number; height: number } {
  const scale = Math.max(
    0,
    Math.min((canvas.width - room) / box.width, (canvas.height - room) / box.height),
  );
  const width = Math.round(box.width * scale);
  const height = Math.round(box.height * scale);
  return {
    scale,
    width,
    height,
    left: Math.max(0, Math.floor((canvas.width - width) / 2)),
    top: Math.max(0, Math.floor((canvas.height - height) / 2)),
  };
}
