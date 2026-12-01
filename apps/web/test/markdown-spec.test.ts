// @vitest-environment jsdom
import { Editor } from "@tiptap/react";
import { describe, expect, it } from "vitest";
import { markdownExtensions } from "../src/lib/markdown-editor-extensions.ts";
import { loadMarkdown, serializeMarkdown } from "../src/lib/markdown-text.ts";

/** TK-115l : une section de la spec passe dans l'éditeur et ressort sans rien perdre ni rien ajouter. */
function roundTrip(markdown: string): string {
  const editor = new Editor({ extensions: markdownExtensions("spec") });
  loadMarkdown(editor, markdown, "spec");
  const out = serializeMarkdown(editor, "spec");
  editor.destroy();
  return out;
}

describe("Markdown d'une section de la spec", () => {
  it.each([
    "## Authentification\n\n- Mots de passe hachés (NFR-006, ADR-059).\n- Jeton : 30 minutes.\n\n### Détail\n\nTexte **gras**, *italique* et ~~barré~~.",
    "Le champ user_id et la clé `DATABASE_URL`, chemin /tasks/<id> ou `Array<string>`.",
    "```ts\nconst a: Array<string> = [];\n// <b> & user_id\n```\n\n1. un\n2. deux",
    "# Titre 1\n\n#### Titre 4\n\n> citation\n\n---\n\nligne une\nligne deux",
    "5 < 6 et a > b & c, 100 % ≥ 99, [à compléter] et [lien](https://koklo.dev).",
    "| Env     | Base       |\n| ------- | ---------- |\n| Recette | PostgreSQL |",
  ])("gardé tel quel : %s", (markdown) => {
    expect(roundTrip(markdown)).toBe(markdown);
  });

  it("rien d'exécutable : balises gardées en texte, image et adresse douteuse réduites à leur texte", () => {
    const out = roundTrip(
      "<script>alert(1)</script> ![une image](http://x/y.png) [clic](javascript:alert(1))",
    );
    expect(out).not.toMatch(/\]\(\s*javascript:|!\[/);
    expect(out).toContain("une image");
    const editor = new Editor({ extensions: markdownExtensions("spec") });
    loadMarkdown(editor, "<img src=x onerror=alert(1)>", "spec");
    expect(editor.getHTML()).not.toContain("<img");
    editor.destroy();
  });

  it("un « > » en début de ligne ne devient pas une citation au prochain enregistrement", () => {
    const once = roundTrip("\\> pas une citation");
    expect(roundTrip(once)).toBe(once);
    expect(once.startsWith(">")).toBe(false);
  });
});
