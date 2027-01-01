import {
  DeliverableCode,
  DeliverableGroups,
  DeliverableHeader,
  DeliverableItems,
  DeliverableSectionPicker,
  DeliverableSheet,
  DeliverableStatus,
  DeliverableViewSwitch,
} from "@koklo/ui";
import { useState } from "react";
import { useMessages } from "../lib/i18n.tsx";
import { useDemoContent } from "./demo-content.ts";
import { Section } from "./ui-section.tsx";

interface DemoTable {
  id: string;
  role: string;
  fields: string;
}

/** The deliverable's pieces (KO-1303): the head, a section's groups, a group's items, an item's sheet and its file. */
export function DeliverableSection({ scope }: { scope: string }) {
  const m = useMessages();
  const { text } = useDemoContent();
  const [view, setView] = useState<"sheet" | "yaml">("sheet");
  const [section, setSection] = useState("tables");
  const pagination = {
    navigation: `${m["web.devUi.deliverable.items"]()} (${scope})`,
    previous: text.pagination.previous,
    next: text.pagination.next,
    page: text.pagination.page,
  };
  const tables: DemoTable[] = [
    {
      id: "rendez_vous",
      role: m["web.devUi.deliverable.roleOne"](),
      fields: m["web.devUi.deliverable.fieldsCount"]({ count: 8 }),
    },
    {
      id: "creneaux",
      role: m["web.devUi.deliverable.roleTwo"](),
      fields: m["web.devUi.deliverable.fieldsCount"]({ count: 4 }),
    },
  ];
  const yes = m["web.devUi.deliverable.yes"]();
  return (
    <Section title={m["web.devUi.section.deliverable"]()}>
      <DeliverableSectionPicker
        label={m["web.devUi.deliverable.picker"]()}
        value={section}
        options={[
          { value: "tables", label: m["web.devUi.deliverable.sectionTables"]() },
          { value: "samples", label: m["web.devUi.deliverable.sectionSamples"]() },
        ]}
        onChange={setSection}
      />
      <DeliverableHeader
        title={m["web.devUi.deliverable.title"]()}
        subtitle={m["web.devUi.deliverable.subtitle"]()}
        back={{ label: m["web.devUi.deliverable.back"](), onBack: () => {} }}
        status={<DeliverableStatus tone="frozen" label={m["web.devUi.deliverable.frozen"]()} />}
      />
      <DeliverableGroups
        groups={[
          {
            id: "reservations",
            title: m["web.devUi.deliverable.groupOne"](),
            description: m["web.devUi.deliverable.groupOneLead"](),
            count: 2,
          },
          {
            id: "clientes",
            title: m["web.devUi.deliverable.groupTwo"](),
            description: m["web.devUi.deliverable.groupTwoLead"](),
            count: 1,
          },
        ]}
        onOpen={() => {}}
        labels={{
          table: m["web.devUi.deliverable.groups"](),
          group: m["web.devUi.deliverable.group"](),
          content: m["web.devUi.deliverable.content"](),
          count: m["web.devUi.deliverable.count"](),
          open: m["web.devUi.deliverable.open"](),
          range: text.pagination.range,
          pagination,
        }}
      />
      <DeliverableItems
        columns={[
          {
            id: "table",
            header: m["web.devUi.deliverable.table"](),
            kind: "mono",
            width: "30%",
            cell: (row: DemoTable) => row.id,
          },
          { id: "role", header: m["web.devUi.deliverable.role"](), cell: (row) => row.role },
          {
            id: "fields",
            header: m["web.devUi.deliverable.fields"](),
            width: "22%",
            cell: (row) => row.fields,
          },
        ]}
        rows={tables}
        rowKey={(row) => row.id}
        onOpen={() => {}}
        total={tables.length}
        page={1}
        perPage={8}
        onPage={() => {}}
        labels={{
          table: m["web.devUi.deliverable.items"](),
          open: m["web.devUi.deliverable.open"](),
          range: text.pagination.range,
          pagination,
        }}
      />
      <DeliverableViewSwitch
        label={m["web.devUi.deliverable.view"]()}
        sheet={m["web.devUi.deliverable.sheet"]()}
        yaml={m["web.devUi.deliverable.yaml"]()}
        value={view}
        onChange={setView}
      />
      {view === "yaml" ? (
        <DeliverableCode
          title={m["web.devUi.deliverable.file"]()}
          code={text.tabs.yamlBody}
          missing={m["web.devUi.deliverable.missing"]()}
        />
      ) : (
        <DeliverableSheet
          label={m["web.devUi.deliverable.sheetLabel"]()}
          rows={[
            {
              label: m["web.devUi.deliverable.domain"](),
              value: m["web.devUi.deliverable.groupOne"](),
            },
            {
              label: m["web.devUi.deliverable.role"](),
              value: m["web.devUi.deliverable.roleOne"](),
            },
          ]}
          table={{
            title: m["web.devUi.deliverable.fields"](),
            columns: [
              m["web.devUi.deliverable.field"](),
              m["web.devUi.deliverable.type"](),
              m["web.devUi.deliverable.required"](),
            ],
            rows: [
              ["id", "uuid", yes],
              ["cliente_id", "→ clientes", yes],
            ],
          }}
        />
      )}
    </Section>
  );
}
