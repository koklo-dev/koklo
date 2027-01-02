import { fireEvent, render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import axe from "axe-core";
import { describe, expect, it, vi } from "vitest";
import { DiagramCanvas, fitScale, nextZoom } from "./canvas.tsx";
import { DiagramLines, DiagramTag } from "./lines.tsx";
import { DiagramFile, DiagramPanel, DiagramPanelPart } from "./panel.tsx";

const labels = {
  canvas: "Diagramme de toute la base",
  zoomIn: "Zoomer",
  zoomOut: "Dézoomer",
  fit: "Ajuster",
  zoom: (percent: number) => `Zoom ${percent} %, revenir à 100 %`,
  minimap: "Mini-carte",
};

describe("the zoom", () => {
  it("goes from one step to the next, and stops at the ends", () => {
    expect(nextZoom(72, 1)).toBe(75);
    expect(nextZoom(72, -1)).toBe(67);
    expect(nextZoom(100, 1)).toBe(110);
    expect(nextZoom(100, -1)).toBe(90);
    expect(nextZoom(50, -1)).toBe(50);
    expect(nextZoom(200, 1)).toBe(200);
    expect(nextZoom(400, -1)).toBe(200);
  });

  it("fits the drawing in its window, never above 100 %", () => {
    expect(fitScale(1000, 500, { width: 2000, height: 2000 })).toBe(1);
    expect(fitScale(2000, 500, { width: 1056, height: 900 })).toBe(0.5);
    expect(fitScale(0, 0, { width: 100, height: 100 })).toBe(1);
    expect(fitScale(100_000, 100, { width: 100, height: 100 })).toBe(0.2);
  });
});

describe("DiagramCanvas", () => {
  const draw = () =>
    render(
      <DiagramCanvas
        width={2000}
        height={1000}
        labels={labels}
        summary="12 tables · 5 domaines · 14 relations"
        tools={<button type="button">Fiche</button>}
        legend={<span>id clé</span>}
        minimap={[
          { id: "cli", x: 0, y: 0, w: 300, h: 300, tone: "zone" },
          { id: "clientes", x: 10, y: 10, w: 100, h: 100, tone: "current" },
        ]}
        focus={{ x: 10, y: 10, w: 100, h: 100 }}
      >
        <button type="button" data-diagram-node>
          clientes
        </button>
      </DiagramCanvas>,
    );

  it("is fitted to its window, and zooms by steps", async () => {
    draw();
    expect(screen.getByText("12 tables · 5 domaines · 14 relations")).toBeDefined();
    // jsdom measures nothing: the window is 1000 × 600, the drawing fits at 47 %.
    const percent = screen.getByRole("button", { name: /Zoom 47 %/ });
    expect(percent.textContent).toBe("47 %");
    expect(screen.getByRole("button", { name: "Ajuster" }).getAttribute("aria-pressed")).toBe(
      "true",
    );
    expect(screen.queryByRole("button", { name: "Mini-carte" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Zoomer" }));
    expect(screen.getByRole("button", { name: /Zoom 50 %/ })).toBeDefined();
    // Larger than the window: the mini-map shows where one is.
    await userEvent.click(screen.getByRole("button", { name: /Zoom 50 %/ }));
    expect(screen.getByRole("button", { name: /Zoom 100 %/ })).toBeDefined();
    const minimap = screen.getByRole("button", { name: "Mini-carte" });
    fireEvent.click(minimap, { clientX: 40, clientY: 40 });
    await userEvent.click(screen.getByRole("button", { name: "Dézoomer" }));
    expect(screen.getByRole("button", { name: /Zoom 90 %/ })).toBeDefined();
    await userEvent.click(screen.getByRole("button", { name: "Ajuster" }));
    expect(screen.getByRole("button", { name: /Zoom 47 %/ })).toBeDefined();
  });

  it("zooms with Ctrl and the wheel, and moves when the canvas is dragged", () => {
    draw();
    const canvas = screen.getByRole("region", { name: "Diagramme de toute la base" });
    fireEvent.wheel(canvas, { deltaY: -100, ctrlKey: true });
    expect(screen.getByRole("button", { name: /Zoom 50 %/ })).toBeDefined();
    fireEvent.wheel(canvas, { deltaY: 100, metaKey: true });
    expect(screen.getByRole("button", { name: /Zoom 50 %/ })).toBeDefined();
    fireEvent.wheel(canvas, { deltaY: 100 });
    fireEvent.pointerDown(canvas, { button: 0, clientX: 100, clientY: 100, pointerId: 1 });
    fireEvent.pointerMove(canvas, { clientX: 60, clientY: 80, pointerId: 1 });
    expect(canvas.scrollLeft).toBe(40);
    fireEvent.pointerUp(canvas, { pointerId: 1 });
    fireEvent.pointerMove(canvas, { clientX: 0, clientY: 0, pointerId: 1 });
    expect(canvas.scrollLeft).toBe(40);
    // A node keeps its click: the canvas does not move under it.
    fireEvent.pointerDown(screen.getByRole("button", { name: "clientes" }), { button: 0 });
    fireEvent.scroll(canvas);
  });

  it("is accessible", async () => {
    const { container } = draw();
    const results = await axe.run(container);
    expect(results.violations).toEqual([]);
  });
});

describe("the lines and their tags", () => {
  it("draws orthogonal lines, the selected ones in the accent, and places the tags", () => {
    const { container } = render(
      <div>
        <DiagramLines
          width={400}
          height={200}
          lines={[
            {
              id: "a",
              points: [
                [0, 10],
                [50, 10],
                [50, 90],
              ],
              hot: true,
              arrow: true,
            },
            {
              id: "b",
              points: [
                [0, 0],
                [100, 0],
              ],
              dashed: true,
              thin: true,
              arrow: true,
            },
          ]}
        />
        <DiagramTag x={10} y={20} mono hot>
          n
        </DiagramTag>
        <DiagramTag x={10} y={20} align="center">
          HTTPS
        </DiagramTag>
        <DiagramTag x={10} y={20} align="end">
          SQL
        </DiagramTag>
      </div>,
    );
    const paths = container.querySelectorAll("path.ko-diagram__line");
    expect(paths).toHaveLength(2);
    // The selected line is drawn last, above the others.
    expect(paths[1]?.getAttribute("d")).toBe("M0.0 10.0 L50.0 10.0 L50.0 90.0");
    expect(paths[1]?.getAttribute("class")).toContain("ko-diagram__line--hot");
    expect(paths[0]?.getAttribute("class")).toContain("ko-diagram__line--dashed");
    expect(screen.getByText("HTTPS").style.transform).toBe("translateX(-50%)");
    expect(screen.getByText("SQL").style.transform).toBe("translateX(-100%)");
    expect(screen.getByText("n").className).toContain("ko-diagram__tag--hot");
  });
});

describe("the sheet beside the drawing", () => {
  const panelLabels = {
    panel: "Fiche de rendez_vous",
    close: "Fermer la fiche",
    views: "Affichage",
    sheet: "Fiche",
    yaml: "YAML",
  };

  it("shows the sheet, switches to the file and closes", async () => {
    const onView = vi.fn();
    const onClose = vi.fn();
    const { container } = render(
      <DiagramPanel
        code="rendez_vous"
        title="Rendez-vous"
        view="sheet"
        onView={onView}
        labels={panelLabels}
        onClose={onClose}
      >
        <DiagramPanelPart title="Champs">
          <p>id</p>
        </DiagramPanelPart>
      </DiagramPanel>,
    );
    expect(screen.getByRole("region", { name: "Fiche de rendez_vous" })).toBeDefined();
    expect(screen.getByRole("region", { name: "Champs" })).toBeDefined();
    await userEvent.click(screen.getByRole("radio", { name: "YAML" }));
    expect(onView).toHaveBeenCalledWith("yaml");
    await userEvent.click(screen.getByRole("button", { name: "Fermer la fiche" }));
    expect(onClose).toHaveBeenCalled();
    expect((await axe.run(container)).violations).toEqual([]);
  });

  it("has no tabs when there is one view, and goes back to the sheet", async () => {
    const onView = vi.fn();
    const { rerender } = render(
      <DiagramPanel code="ADR-002" title="pg-boss" labels={panelLabels} onClose={() => {}}>
        <p>Contexte</p>
      </DiagramPanel>,
    );
    expect(screen.queryByRole("radio")).toBeNull();
    rerender(
      <DiagramPanel
        code="api"
        title="API"
        view="yaml"
        onView={onView}
        labels={panelLabels}
        onClose={() => {}}
      >
        <p>id: api</p>
      </DiagramPanel>,
    );
    await userEvent.click(screen.getByRole("radio", { name: "Fiche" }));
    expect(onView).toHaveBeenCalledWith("sheet");
  });

  it("numbers the file's lines and sets the keys apart", () => {
    const { container, rerender } = render(
      <DiagramFile
        path="data/tables/rendez_vous.yaml"
        content={"id: rendez_vous\nfields:\n  - name: id\n    # a note\n"}
        labels={{
          source: "Source de vérité",
          note: "Un fichier par table.",
          missing: "Aucun fichier",
        }}
      />,
    );
    expect(screen.getByText("Source de vérité")).toBeDefined();
    expect(container.querySelectorAll(".ko-diagram-file__line")).toHaveLength(4);
    expect(container.querySelectorAll(".ko-diagram-file__key")[0]?.textContent).toBe("id:");
    expect(container.querySelectorAll(".ko-diagram-file__key")[2]?.textContent).toBe("  - name:");
    expect(screen.getByText("Un fichier par table.")).toBeDefined();
    rerender(
      <DiagramFile
        path="data/tables/x.yaml"
        content={null}
        labels={{ source: "Source de vérité", missing: "Aucun fichier" }}
      />,
    );
    expect(screen.getByText("Aucun fichier")).toBeDefined();
  });
});
