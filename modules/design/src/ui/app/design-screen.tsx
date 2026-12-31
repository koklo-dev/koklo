import { bindMessages } from "@koklo/kit";
import {
  type AppWindowProps,
  useModuleHost,
  useShell,
  WindowBreadcrumb,
  type WindowCrumb,
  WindowSidebarSection,
} from "@koklo/shell";
import { Button, SkeletonList, useFormat } from "@koklo/ui";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { designMessages } from "../../messages.ts";
import type { DesignOverview } from "../../operations/read.ts";
import { EmptyOverview, Overview } from "./overview.tsx";
import { H1, HEADING, LEAD, PAGE } from "./styles.ts";
import type { Messages } from "./words.ts";

/** The pages of the window, from its address. */
export type Place =
  | { readonly page: "overview" }
  | { readonly page: "system" }
  | { readonly page: "supports" }
  | { readonly page: "screens" }
  | { readonly page: "journey"; readonly journey: string };

export function placeOf(path: string, params: Readonly<Record<string, string>>): Place {
  const route = path.split("?")[0] ?? "/";
  if (route.startsWith("/journey/") && params.journey) {
    return { page: "journey", journey: params.journey };
  }
  if (route === "/system") return { page: "system" };
  if (route === "/supports") return { page: "supports" };
  if (route === "/screens") return { page: "screens" };
  return { page: "overview" };
}

/** The Design's overview, read again when something changed here or elsewhere; what was read stays meanwhile. */
function useOverview() {
  const { projectId, call, onChanged } = useModuleHost();
  const [data, setData] = useState<DesignOverview>();
  const [failed, setFailed] = useState(false);
  const latest = useRef(0);
  const reload = useCallback(() => {
    latest.current += 1;
    const mine = latest.current;
    setFailed(false);
    call<DesignOverview>("design.overview", { projectId }).then(
      (read) => mine === latest.current && setData(read),
      () => mine === latest.current && setFailed(true),
    );
  }, [call, projectId]);
  useEffect(() => reload(), [reload]);
  useEffect(() => onChanged?.(reload), [onChanged, reload]);
  return { data, failed, reload };
}

/** A page whose content comes with a later ticket of the sprint: its title, its sentence, and that it is coming. */
function Placeholder({ title, lead, m }: { title: string; lead: string; m: Messages }) {
  return (
    <div style={PAGE}>
      <div style={HEADING}>
        <h1 style={H1}>{title}</h1>
        <p style={LEAD}>{lead}</p>
      </div>
      <p style={{ ...LEAD, fontSize: 14 }}>{m["design.placeholder.soon"]()}</p>
    </div>
  );
}

function PlaceholderOf({ place, data, m }: { place: Place; data: DesignOverview; m: Messages }) {
  if (place.page === "system") {
    return (
      <Placeholder
        title={m["design.sidebar.system"]()}
        lead={m["design.placeholder.system"]()}
        m={m}
      />
    );
  }
  if (place.page === "supports") {
    return (
      <Placeholder
        title={m["design.sidebar.supports"]()}
        lead={m["design.placeholder.supports"]()}
        m={m}
      />
    );
  }
  if (place.page === "screens") {
    return (
      <Placeholder
        title={m["design.sidebar.screens"]()}
        lead={m["design.placeholder.screens"]()}
        m={m}
      />
    );
  }
  const journey =
    place.page === "journey" ? data.journeys.find((item) => item.id === place.journey) : undefined;
  const count = journey?.count ?? 0;
  return (
    <Placeholder
      title={journey?.title ?? (place.page === "journey" ? place.journey : "")}
      lead={m["design.placeholder.journeyCount"]({ count })}
      m={m}
    />
  );
}

/** Écrans, with its count, then one line per journey with its own (board FinDesign). */
function DesignSidebar({
  data,
  place,
  navigate,
  m,
}: {
  data: DesignOverview | undefined;
  place: Place;
  navigate(path: string): void;
  m: Messages;
}) {
  return (
    <WindowSidebarSection
      label={m["design.sidebar.journeys"]()}
      hideLabel
      entries={[
        {
          id: "screens",
          label: m["design.sidebar.screens"](),
          icon: "web",
          // "Écrans 0" in the empty state too (KO-701's acceptance criteria).
          count: data?.screens.total ?? 0,
          current: place.page === "screens",
          onSelect: () => navigate("/screens"),
          children: (data?.journeys ?? []).map((journey) => ({
            id: journey.id,
            label: journey.title,
            count: journey.count,
            current: place.page === "journey" && place.journey === journey.id,
            onSelect: () => navigate(`/journey/${encodeURIComponent(journey.id)}`),
          })),
        },
      ]}
    />
  );
}

/**
 * The Design window (KO-701): Aperçu, Charte, Supports, Écrans with its count and one line per journey in its sidebar;
 * the overview at `/`, or the empty state before anything exists. Charte, Supports, Écrans and the journeys come with
 * their tickets (KO-704, KO-706, KO-708).
 */
export default function DesignScreen({ path, params, navigate }: AppWindowProps) {
  const { locale } = useFormat();
  const m = useMemo(() => bindMessages(designMessages, locale), [locale]);
  const host = useModuleHost();
  const { openApp, openPanel } = useShell();
  const place = placeOf(path, params);
  const { data, failed, reload } = useOverview();
  const titles: Record<Exclude<Place["page"], "overview" | "journey">, string> = {
    system: m["design.sidebar.system"](),
    supports: m["design.sidebar.supports"](),
    screens: m["design.sidebar.screens"](),
  };
  const journey =
    place.page === "journey" ? data?.journeys.find((item) => item.id === place.journey) : undefined;
  const trail: WindowCrumb[] = [
    { id: "framing", label: m["design.trail.framing"](), onSelect: () => openApp("framing") },
    {
      id: "design",
      label: m["design.app.title"](),
      ...(place.page === "overview" ? {} : { onSelect: () => navigate("/") }),
    },
    ...(place.page === "journey"
      ? [
          { id: "screens", label: titles.screens, onSelect: () => navigate("/screens") },
          { id: "journey", label: journey?.title ?? place.journey },
        ]
      : place.page === "overview"
        ? []
        : [{ id: place.page, label: titles[place.page] }]),
  ];
  const setLogo = async (logo: string | null) => {
    await host.call("design.setLogo", { projectId: host.projectId, logo });
    if (host.changed) host.changed();
    else reload();
  };
  const head = (
    <>
      <WindowBreadcrumb label={m["design.trail.label"]()} items={trail} />
      <DesignSidebar data={data} place={place} navigate={navigate} m={m} />
    </>
  );
  if (!data) {
    return (
      <>
        {head}
        <div style={PAGE}>
          {failed ? (
            <div role="alert" style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <span>{m["design.load.failed"]()}</span>
              <Button onClick={reload}>{m["design.load.retry"]()}</Button>
            </div>
          ) : (
            <SkeletonList label={m["design.load.loading"]()} />
          )}
        </div>
      </>
    );
  }
  return (
    <>
      {head}
      {place.page !== "overview" ? (
        <PlaceholderOf place={place} data={data} m={m} />
      ) : data.empty ? (
        <EmptyOverview data={data} onPropose={() => openPanel("koklo")} onLogo={setLogo} m={m} />
      ) : (
        <Overview data={data} onOpen={navigate} m={m} />
      )}
    </>
  );
}
