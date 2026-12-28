import { useModuleHost } from "@koklo/shell";
import { Button, Icon } from "@koklo/ui";
import { type CSSProperties, type ReactNode, useEffect, useState } from "react";
import type { Messages } from "./labels.ts";
import { MUTED } from "./styles.ts";

const CENTER: CSSProperties = {
  flex: 1,
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
  justifyContent: "center",
  gap: 10,
  paddingBlockEnd: 18,
  textAlign: "center",
  color: "var(--ko-muted)",
};

/** What the dialog and the empty state read of the idea; undefined while unknown. */
export interface IdeaRead {
  readonly version: number | null;
  readonly pages: readonly string[];
}

export function useIdea(): IdeaRead | undefined {
  const host = useModuleHost();
  const [read, setRead] = useState<IdeaRead>();
  useEffect(() => {
    let live = true;
    host
      .call<{
        published: { version: number } | null;
        pages?: readonly { contentMd: string }[];
      }>("idea.get", { projectId: host.projectId })
      .then(
        (idea) =>
          live &&
          setRead({
            version: idea?.published?.version ?? null,
            pages: (idea?.pages ?? []).map((page) => page.contentMd),
          }),
        () => undefined,
      );
    return () => {
      live = false;
    };
  }, [host]);
  return read;
}

/** Nothing written yet (board FinCadrageVide). */
export function EmptySpec({
  canWrite,
  onWrite,
  onPropose,
  skip,
  m,
}: {
  /** "Not for this version", for who may set the deliverable aside. */
  skip?: ReactNode;
  canWrite: boolean;
  onWrite(): void;
  onPropose(): void;
  m: Messages;
}) {
  const idea = useIdea()?.version ?? null;
  return (
    <div style={CENTER}>
      <span
        aria-hidden="true"
        className="ko-app-tile"
        style={
          {
            "--ko-tile-from": "var(--ko-app-cobalt-from)",
            "--ko-tile-to": "var(--ko-app-cobalt-to)",
            inlineSize: 68,
            blockSize: 68,
            borderRadius: 20,
          } as CSSProperties
        }
      >
        <Icon name="checklist" size={32} />
      </span>
      <h2 style={{ margin: "10px 0 0", fontSize: 24, fontWeight: 650, color: "var(--ko-text)" }}>
        {m["functional.empty.title"]()}
      </h2>
      <p style={{ margin: 0, maxInlineSize: 440, fontSize: 15, lineHeight: 1.5 }}>
        {m["functional.empty.lead"]()}
      </p>
      {canWrite ? (
        <>
          <div style={{ display: "flex", gap: 8, marginBlockStart: 14 }}>
            <Button variant="koklo" icon="auto_awesome" onClick={onPropose}>
              {m["functional.empty.propose"]()}
            </Button>
            <Button variant="quiet" onClick={onWrite}>
              {m["functional.empty.write"]()}
            </Button>
          </div>
          {idea === null ? null : (
            <p style={{ ...MUTED, marginBlockStart: 8, fontSize: 13 }}>
              {m["functional.empty.reads"]({ version: idea })}
            </p>
          )}
        </>
      ) : (
        <p style={MUTED}>{m["functional.empty.nothing"]()}</p>
      )}
      {skip ? <div style={{ marginBlockStart: 18 }}>{skip}</div> : null}
    </div>
  );
}
