import { Button } from "@koklo/ui";
import { useId, useRef, useState } from "react";
import { LOGO_BOX, LOGO_PICTURE, ROW } from "./styles.ts";
import type { Messages } from "./words.ts";

/** Side of the kept picture in px, as for the organization's logo (KO-103): sharp at 64 px on dense screens. */
const SIDE = 128;
const MAX_LENGTH = 80_000;
const TYPES = ["image/png", "image/jpeg", "image/webp"];

/** A picture shrunk to a square of `SIDE` px, as a PNG data URL; rejects a file the browser cannot draw. */
export async function shrinkLogo(file: Blob): Promise<string> {
  if (!TYPES.includes(file.type)) throw new Error("type");
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  canvas.width = SIDE;
  canvas.height = SIDE;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("canvas");
  const scale = Math.min(SIDE / bitmap.width, SIDE / bitmap.height);
  const width = bitmap.width * scale;
  const height = bitmap.height * scale;
  context.drawImage(bitmap, (SIDE - width) / 2, (SIDE - height) / 2, width, height);
  const url = canvas.toDataURL("image/png");
  if (url.length > MAX_LENGTH) throw new Error("size");
  return url;
}

/**
 * The client's optional logo (sprint 7 decision): Koklo takes its main colour when it proposes the design system. A
 * person who may write the Design drops one, changes it or removes it; the others only see it.
 */
export function LogoPicker({
  logo,
  canWrite,
  onChange,
  shrink = shrinkLogo,
  m,
}: {
  logo: string | null;
  canWrite: boolean;
  onChange(logo: string | null): Promise<void>;
  /** How a picked file becomes a data URL (a test gives its own). */
  shrink?: (file: Blob) => Promise<string>;
  m: Messages;
}) {
  const input = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const save = async (next: string | null) => {
    setBusy(true);
    try {
      await onChange(next);
    } catch {
      setError(m["design.logo.failed"]());
    } finally {
      setBusy(false);
    }
  };
  const picked = async (file: File | undefined) => {
    if (!file) return;
    setError(undefined);
    let url: string;
    try {
      url = await shrink(file);
    } catch {
      setError(m["design.logo.refused"]());
      return;
    }
    await save(url);
  };
  if (!canWrite && !logo) return null;
  return (
    <section style={LOGO_BOX} aria-labelledby={titleId}>
      {logo ? <img src={logo} alt={m["design.logo.alt"]()} style={LOGO_PICTURE} /> : null}
      <div
        style={{ flex: 1, minInlineSize: 220, display: "flex", flexDirection: "column", gap: 4 }}
      >
        <h2 id={titleId} style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>
          {m["design.logo.title"]()}
        </h2>
        <p style={{ margin: 0, fontSize: 14, color: "var(--ko-muted)" }}>
          {logo ? m["design.logo.set"]() : m["design.logo.none"]()}
        </p>
        {error ? (
          <p role="alert" style={{ margin: 0, fontSize: 14, color: "var(--ko-danger-text)" }}>
            {error}
          </p>
        ) : null}
      </div>
      {canWrite ? (
        <div style={ROW}>
          <input
            ref={input}
            type="file"
            accept={TYPES.join(",")}
            hidden
            data-testid="design-logo-file"
            onChange={(event) => {
              void picked(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
          <Button size="sm" icon="upload" disabled={busy} onClick={() => input.current?.click()}>
            {logo ? m["design.logo.change"]() : m["design.logo.add"]()}
          </Button>
          {logo ? (
            <Button size="sm" variant="quiet" disabled={busy} onClick={() => void save(null)}>
              {m["design.logo.remove"]()}
            </Button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
