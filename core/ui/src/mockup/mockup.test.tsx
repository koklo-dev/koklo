import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { FRAME_CSP, FRAME_SANDBOX, frameDocument } from "./frame-document.ts";
import { fitOn, frameGeometry, roomOn } from "./frames.ts";
import { MockupFrame } from "./mockup-frame.tsx";

/** A mockup's document as the sanitizer leaves it (KO-802): a head, a page. */
const DOCUMENT =
  '<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>S-05</title></head><body><main>Vos coordonnées</main></body></html>';

afterEach(cleanup);

describe("the frame's document (KO-802)", () => {
  it("puts the policy first in the head: nothing loads, no script, fonts and images inside only", () => {
    const srcdoc = frameDocument(
      DOCUMENT,
      '@font-face{font-family:"Inter";src:url(data:font/woff2;base64,AA)}',
    );
    expect(FRAME_CSP).toBe(
      "default-src 'none'; style-src 'unsafe-inline'; font-src data:; img-src data:; form-action 'none'; base-uri 'none'",
    );
    expect(FRAME_CSP).not.toMatch(/script-src|'self'|https?:/);
    const head = srcdoc.slice(srcdoc.indexOf("<head>") + 6);
    expect(
      head.startsWith(`<meta http-equiv="Content-Security-Policy" content="${FRAME_CSP}">`),
    ).toBe(true);
    expect(head).toContain('<meta name="referrer" content="no-referrer">');
    expect(head.indexOf("@font-face")).toBeLessThan(head.indexOf("<meta charset"));
  });

  it("keeps a font face from closing its style", () => {
    expect(
      frameDocument("<html><head></head><body></body></html>", "</style><script>x</script>"),
    ).not.toContain("</style><script>");
  });
});

describe("the supports' frames (KO-802)", () => {
  it("lays a phone out at 390 px and fits it on the board's canvas as the board draws it", () => {
    const phone = frameGeometry("phone", 390);
    expect(phone.page).toEqual({ width: 390, height: 844 });
    const fit = fitOn({ width: 821, height: 597 }, phone, roomOn(821, "phone"));
    expect(fit.height).toBe(560);
    expect(fit.width).toBeGreaterThanOrEqual(268);
    expect(fit.width).toBeLessThanOrEqual(270);
  });

  it("lays the desktop out at the supports' width and draws its browser as the board does, never cropped", () => {
    const desktop = frameGeometry("desktop", 1440);
    expect(desktop.page).toEqual({ width: 1440, height: 990 });
    expect(desktop.bar).not.toBeNull();
    const fit = fitOn({ width: 821, height: 597 }, desktop, roomOn(821, "desktop"));
    expect(Math.abs(fit.width - 600)).toBeLessThanOrEqual(6);
    const narrow = fitOn({ width: 521, height: 560 }, desktop, roomOn(521, "desktop"));
    expect(narrow.width).toBeLessThanOrEqual(521);
    expect(narrow.width).toBeGreaterThan(460);
    expect(frameGeometry("desktop", 1280).page).toEqual({ width: 1280, height: 880 });
    expect(frameGeometry("tablet").page).toEqual({ width: 768, height: 1024 });
  });
});

describe("a mockup in its frame (KO-802, KO-808)", () => {
  it("renders the document without any sandbox permission, its policy first, the desktop's address in its bar", async () => {
    render(
      <MockupFrame
        html={DOCUMENT}
        geometry={frameGeometry("desktop")}
        scale={0.5}
        address="reserver.salon-lumiere.fr"
        title="S-05 sur ordinateur"
      />,
    );
    const frame = await waitFor(() => screen.getByTitle("S-05 sur ordinateur"));
    expect(frame.getAttribute("sandbox")).toBe(FRAME_SANDBOX);
    expect(frame.getAttribute("srcdoc")).toContain(`content="${FRAME_CSP}"`);
    expect(screen.getByText("reserver.salon-lumiere.fr")).toBeTruthy();
  });

  it("draws the phone without a browser bar", async () => {
    const { container } = render(
      <MockupFrame html={DOCUMENT} geometry={frameGeometry("phone")} scale={1} title="S-05" />,
    );
    await waitFor(() => screen.getByTitle("S-05"));
    expect(container.querySelector('[data-frame="phone"]')).not.toBeNull();
    expect(screen.queryByText("reserver.salon-lumiere.fr")).toBeNull();
  });
});
