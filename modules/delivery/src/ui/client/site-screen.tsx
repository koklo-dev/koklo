import { bindMessages } from "@koklo/kit";
import { type AppWindowProps, readOf, useModuleHost, useShell } from "@koklo/shell";
import { Button, SkeletonList, useFormat } from "@koklo/ui";
import { type CSSProperties, useCallback, useEffect, useMemo, useState } from "react";
import { deliveryMessages } from "../../messages.ts";
import type { ClientSiteRead } from "../../operations/client-site.ts";
import {
  ALERT,
  BANNER,
  BANNER_LEAD,
  BANNER_TEXT,
  BANNER_TITLE,
  FOOT,
  H1,
  HEAD,
  LEAD,
  PAGE,
  SECTION_TITLE,
} from "../app/styles.ts";
import { hrefOf, type Messages } from "../app/words.ts";

/** What her window reads of the release notes (`acceptance.clientNotes`, KO-1008). */
interface Notes {
  readonly version: string | null;
  readonly notes: {
    readonly lines: readonly { title: string; text: string }[];
    readonly later: string | null;
  } | null;
}

/** Her project's window, where the next version is prepared. */
const PROJECT_APP = "idea";

const LINES: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  margin: 0,
  padding: "4px 20px",
  listStyle: "none",
  borderRadius: 16,
  background: "var(--ko-raised)",
  boxShadow: "0 1px 2px rgb(0 0 0 / 0.04)",
};
const LINE: CSSProperties = {
  display: "grid",
  gridTemplateColumns: "minmax(140px, 220px) minmax(0, 1fr)",
  columnGap: 24,
  padding: "13px 0",
  borderBlockEnd: "1px solid var(--ko-border)",
  fontSize: 15,
};
const LINE_TITLE: CSSProperties = { fontWeight: 600 };
const SITE: CSSProperties = {
  ...BANNER,
  background: "var(--ko-raised)",
  boxShadow: "0 1px 2px rgb(0 0 0 / 0.04)",
};

/** `Votre site` and the release notes, read again when the delivery or the acceptance changed. */
function useSite() {
  const host = useModuleHost();
  const { projectId, onChanged } = host;
  const read = readOf(host);
  const [site, setSite] = useState<ClientSiteRead | null>();
  const [notes, setNotes] = useState<Notes | null>(null);
  const load = useCallback(() => {
    read<ClientSiteRead>("delivery.clientSite", { projectId }).then(setSite, () =>
      setSite((before) => before ?? null),
    );
    read<Notes>("acceptance.clientNotes", { projectId }).then(setNotes, () => setNotes(null));
  }, [read, projectId]);
  useEffect(() => {
    load();
    return onChanged?.(load);
  }, [load, onChanged]);
  return { site, notes, reload: load };
}

function NotesList({ notes, later, m }: { notes: Notes["notes"]; later?: boolean; m: Messages }) {
  if (!notes || notes.lines.length === 0)
    return <p style={LEAD}>{m["delivery.client.newsNone"]()}</p>;
  const rows = [
    ...notes.lines.map((line) => [line.title, line.text] as const),
    ...(later && notes.later ? [[m["delivery.client.later"](), notes.later] as const] : []),
  ];
  return (
    <ul style={LINES}>
      {rows.map(([title, text], index) => (
        <li
          key={title}
          style={{ ...LINE, ...(index === rows.length - 1 ? { borderBlockEnd: 0 } : {}) }}
        >
          <span style={LINE_TITLE}>{title}</span>
          <span>{text}</span>
        </li>
      ))}
    </ul>
  );
}

/**
 * Her `Votre site` (KO-1107, boards FinMarieSite*): about to go live once she accepted the version, taking a little
 * longer an hour after the merge, then live with its address, what is new, and the next version being prepared. Never a
 * date promised, never who deploys, never GitHub. `/news` gives the release notes of the version live.
 */
export default function SiteScreen({ path }: AppWindowProps) {
  const format = useFormat();
  const m = useMemo(() => bindMessages(deliveryMessages, format.locale), [format.locale]);
  const { openApp, hasApp } = useShell();
  const { site, notes, reload } = useSite();
  const day = (at: string) => format.date(at, { day: "numeric", month: "long" });
  if (site === undefined) {
    return (
      <div style={PAGE}>
        <SkeletonList label={m["delivery.client.loading"]()} />
      </div>
    );
  }
  if (site === null) {
    return (
      <div style={PAGE}>
        <div role="alert" style={ALERT}>
          <span>{m["delivery.client.failed"]()}</span>
          <Button onClick={reload}>{m["delivery.load.retry"]()}</Button>
        </div>
      </div>
    );
  }
  const version = site.version ?? notes?.version ?? "";
  if ((path.split("?")[0] ?? "") === "/news") {
    return (
      <div style={PAGE}>
        <div style={HEAD}>
          <h1 style={H1}>{m["delivery.client.news"]()}</h1>
          {version ? <p style={LEAD}>{m["delivery.client.newsTitle"]({ version })}</p> : null}
        </div>
        <NotesList notes={notes?.notes ?? null} later m={m} />
      </div>
    );
  }
  if (site.state === "live") {
    return (
      <div style={PAGE}>
        <div style={HEAD}>
          <h1 style={H1}>{m["delivery.client.liveTitle"]()}</h1>
          <p style={LEAD}>
            {site.liveAt
              ? m["delivery.client.liveLine"]({ date: day(site.liveAt), version })
              : m["delivery.client.liveLineNoDate"]({ version })}
          </p>
        </div>
        {site.address ? (
          <div style={SITE}>
            <div style={BANNER_TEXT}>
              <p style={BANNER_TITLE}>{site.address}</p>
              <p style={BANNER_LEAD}>{m["delivery.client.book"]()}</p>
            </div>
            <a
              className="ko-button ko-button--primary ko-button--md"
              href={hrefOf(site.address)}
              target="_blank"
              rel="noopener noreferrer"
            >
              {m["delivery.client.open"]()}
            </a>
          </div>
        ) : null}
        <h2 style={SECTION_TITLE}>{m["delivery.client.whatsNew"]()}</h2>
        <NotesList notes={notes?.notes ?? null} m={m} />
        {site.next ? (
          <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
            <p style={{ ...FOOT, fontSize: 14 }}>
              {m["delivery.client.next"]({ version: site.next })}
            </p>
            {hasApp(PROJECT_APP) ? (
              <Button onClick={() => openApp(PROJECT_APP)}>
                {m["delivery.client.openProject"]()}
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
    );
  }
  if (site.state === "none") {
    return (
      <div style={PAGE}>
        <div style={HEAD}>
          <h1 style={H1}>{m["delivery.client.noneTitle"]()}</h1>
          <p style={LEAD}>{m["delivery.client.noneLead"]()}</p>
        </div>
      </div>
    );
  }
  const late = site.state === "late";
  return (
    <div style={PAGE}>
      <div style={HEAD}>
        <h1 style={H1}>
          {late ? m["delivery.client.lateTitle"]() : m["delivery.client.soonTitle"]()}
        </h1>
        <p style={LEAD}>
          {late ? m["delivery.client.lateLead"]() : m["delivery.client.soonLead"]({ version })}
        </p>
      </div>
      <h2 style={SECTION_TITLE}>{m["delivery.client.upcoming"]()}</h2>
      <NotesList notes={notes?.notes ?? null} m={m} />
    </div>
  );
}
