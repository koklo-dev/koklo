import { useShell } from "@koklo/shell";
import { Badge, type BadgeTone, Button, Table, type TableColumn, useFormat } from "@koklo/ui";
import type { OverviewRead } from "../../operations/overview.ts";
import {
  BANNER,
  BANNER_FAILED,
  BANNER_LEAD,
  BANNER_LIVE,
  BANNER_TEXT,
  BANNER_TITLE,
  CELL,
  CELL_MUTED,
  CELL_STRONG,
  FOOT,
  H1,
  HEAD,
  LEAD,
  MONO,
  SECTION_TITLE,
} from "./styles.ts";
import { clientName, environmentName, hrefOf, type Messages } from "./words.ts";

type Environment = OverviewRead["environments"][number];

/** The Acceptance app, where the client signs (KO-1010); Settings, where the repository is linked. */
const ACCEPTANCE_APP = "acceptance";
const SETTINGS_APP = "settings";

/** An environment's state, in words and tone: not followed, live there, ready to go, not live yet. */
function stateOf(
  m: Messages,
  environment: Environment,
  followed: OverviewRead["followed"],
): { text: string; tone: BadgeTone } {
  if (environment.trigger === "none")
    return { text: m["delivery.overview.notFollowed"](), tone: "neutral" };
  if (environment.current) {
    return {
      text: m["delivery.overview.liveOn"]({
        environment: environmentName(m, environment).toLowerCase(),
      }),
      tone: "new",
    };
  }
  if (environment.goLive && followed?.state === "ready") {
    return { text: m["delivery.overview.readyToGo"](), tone: "changed" };
  }
  return { text: m["delivery.overview.notLive"](), tone: "neutral" };
}

function columns(
  m: Messages,
  followed: OverviewRead["followed"],
  when: (at: string) => string,
): TableColumn<Environment>[] {
  return [
    {
      id: "environment",
      header: <span>{m["delivery.overview.colEnvironment"]()}</span>,
      width: "170px",
      cell: (row) => <strong style={CELL_STRONG}>{environmentName(m, row)}</strong>,
    },
    {
      id: "address",
      header: <span>{m["delivery.overview.colAddress"]()}</span>,
      width: "240px",
      cell: (row) =>
        row.trigger === "none" ? (
          <span style={CELL_MUTED}>{m["delivery.overview.local"]()}</span>
        ) : row.address ? (
          <span style={CELL}>{row.address}</span>
        ) : (
          <span style={CELL_MUTED}>{m["delivery.overview.noAddress"]()}</span>
        ),
    },
    {
      id: "version",
      header: <span>{m["delivery.overview.colVersion"]()}</span>,
      width: "150px",
      cell: (row) =>
        row.current ? (
          <span style={MONO}>
            {row.current.version ? `v${row.current.version} · ` : ""}
            {row.current.commit}
          </span>
        ) : (
          <span style={CELL_MUTED}>–</span>
        ),
    },
    {
      id: "last",
      header: <span>{m["delivery.overview.colLast"]()}</span>,
      cell: (row) =>
        row.current ? (
          <span style={CELL}>
            {row.current.refKind === "tag"
              ? m["delivery.overview.lastTag"]({ date: when(row.current.at), tag: row.current.ref })
              : m["delivery.overview.lastBranch"]({
                  date: when(row.current.at),
                  branch: row.current.ref,
                })}
          </span>
        ) : (
          <span style={CELL_MUTED}>–</span>
        ),
    },
    {
      id: "state",
      header: <span>{m["delivery.overview.colState"]()}</span>,
      width: "200px",
      cell: (row) => {
        const state = stateOf(m, row, followed);
        return <Badge tone={state.tone}>{state.text}</Badge>;
      },
    },
  ];
}

/** The banner: where the version followed stands, and the one action that goes with it. */
function Banner({
  data,
  onGoLive,
  m,
}: {
  data: OverviewRead;
  onGoLive(version: string): void;
  m: Messages;
}) {
  const format = useFormat();
  const { openApp, hasApp } = useShell();
  const followed = data.followed;
  const client = clientName(m, data.client);
  const day = (at: string) => format.date(at, { day: "numeric", month: "long" });
  if (!followed) {
    return (
      <div style={BANNER}>
        <div style={BANNER_TEXT}>
          <p style={BANNER_TITLE}>{m["delivery.banner.noVersion"]()}</p>
          <p style={BANNER_LEAD}>{m["delivery.banner.noVersionLead"]()}</p>
        </div>
      </div>
    );
  }
  const version = followed.number;
  const production = data.environments.find((item) => item.goLive);
  const see = (
    <Button variant="primary" onClick={() => onGoLive(version)}>
      {m["delivery.banner.seeGoLive"]()}
    </Button>
  );
  switch (followed.state) {
    case "waiting":
      return (
        <div style={BANNER}>
          <div style={BANNER_TEXT}>
            <p style={BANNER_TITLE}>{m["delivery.banner.waiting"]()}</p>
            <p style={BANNER_LEAD}>{m["delivery.banner.waitingLead"]({ client })}</p>
          </div>
          {hasApp(ACCEPTANCE_APP) ? (
            <Button onClick={() => openApp(ACCEPTANCE_APP)}>
              {m["delivery.banner.openAcceptance"]()}
            </Button>
          ) : null}
        </div>
      );
    case "ready":
      return (
        <div style={BANNER}>
          <div style={BANNER_TEXT}>
            <p style={BANNER_TITLE}>{m["delivery.banner.ready"]({ version })}</p>
            <p style={BANNER_LEAD}>
              {m["delivery.banner.readyLead"]({
                client,
                date: followed.signedAt ? day(followed.signedAt) : "",
              })}
            </p>
          </div>
          {see}
        </div>
      );
    case "running":
      return (
        <div style={BANNER}>
          <div style={BANNER_TEXT}>
            <p style={BANNER_TITLE}>{m["delivery.banner.running"]({ version })}</p>
            <p style={BANNER_LEAD}>{m["delivery.banner.runningLead"]()}</p>
          </div>
          {see}
        </div>
      );
    case "failed":
      return (
        <div style={BANNER_FAILED}>
          <div style={BANNER_TEXT}>
            <p style={BANNER_TITLE}>{m["delivery.banner.failed"]({ version })}</p>
            <p style={BANNER_LEAD}>{m["delivery.banner.failedLead"]()}</p>
          </div>
          {see}
        </div>
      );
    default:
      return (
        <div style={BANNER_LIVE}>
          <div style={BANNER_TEXT}>
            <p style={BANNER_TITLE}>
              {m["delivery.banner.live"]({
                version,
                date: followed.liveAt ? day(followed.liveAt) : "",
              })}
            </p>
            <p style={BANNER_LEAD}>
              {data.next
                ? m["delivery.banner.liveNext"]({
                    client,
                    next: data.next.number,
                    state: data.next.state,
                  })
                : m["delivery.banner.liveLead"]({ client })}
            </p>
          </div>
          {production?.address ? (
            <a
              className="ko-button ko-button--secondary ko-button--md"
              href={hrefOf(production.address)}
              target="_blank"
              rel="noopener noreferrer"
            >
              {m["delivery.banner.openSite"]()}
            </a>
          ) : null}
        </div>
      );
  }
}

/**
 * The overview (KO-1101, boards FinLivraison, FinLivraisonPrete, FinLivraisonEnLigne): `Livraison`, "Koklo suit GitHub :
 * il lit, il ne déploie pas", the banner of the version followed, and the environments with what is online on each.
 */
export function OverviewPage({
  data,
  onGoLive,
  m,
}: {
  data: OverviewRead;
  onGoLive(version: string): void;
  m: Messages;
}) {
  const format = useFormat();
  const { openApp, hasApp } = useShell();
  const when = (at: string) =>
    format.date(at, { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
  return (
    <>
      <div style={HEAD}>
        <h1 style={H1}>{m["delivery.overview.title"]()}</h1>
        <p style={LEAD}>{m["delivery.overview.lead"]()}</p>
      </div>
      {data.repository ? (
        <Banner data={data} onGoLive={onGoLive} m={m} />
      ) : (
        <div style={BANNER}>
          <div style={BANNER_TEXT}>
            <p style={BANNER_TITLE}>{m["delivery.overview.noRepository"]()}</p>
            <p style={BANNER_LEAD}>{m["delivery.overview.noRepositoryLead"]()}</p>
          </div>
          {hasApp(SETTINGS_APP) ? (
            <Button onClick={() => openApp(SETTINGS_APP)}>
              {m["delivery.overview.openSettings"]()}
            </Button>
          ) : null}
        </div>
      )}
      <h2 style={SECTION_TITLE}>{m["delivery.overview.environments"]()}</h2>
      <Table<Environment>
        className="ko-table--list ko-table--stack"
        label={m["delivery.overview.environments"]()}
        rows={data.environments}
        rowKey={(row) => row.id}
        columns={columns(m, data.followed, when)}
      />
      <p style={FOOT}>
        {data.source === "technical"
          ? m["delivery.overview.footTechnical"]()
          : m["delivery.overview.footDefault"]()}
      </p>
    </>
  );
}
