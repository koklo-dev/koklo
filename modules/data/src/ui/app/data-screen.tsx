import {
  type AppWindowProps,
  DeliverableWindow,
  readDeliverableAddress,
  useDeliverableTranslate,
} from "@koklo/shell";
import { dataMessages } from "../../messages.ts";
import { DataDiagram } from "./diagram.tsx";
import { TableEditor } from "./table-editor.tsx";
import { dataView } from "./view.ts";

const KINDS = { diagram: DataDiagram };
const NO_GROUP = "-";

/** `/tables/<group>/<table>?edit=1` changes a table, `/tables/<group>?new=1` adds one to that domain (`-`: none). */
export function editorOf(path: string): { id: string | null; group: string | null } | null {
  const address = readDeliverableAddress(path);
  const query = new URLSearchParams(path.split("?")[1] ?? "");
  if (address.section !== "tables") return null;
  const group = address.group && address.group !== NO_GROUP ? address.group : null;
  if (address.item && query.get("edit") === "1") return { id: address.item, group };
  if (!address.item && query.get("new") === "1") return { id: null, group };
  return null;
}

/**
 * The Data app (KO-1304, boards FinDonnees*): the engine's window (one window, one block) with the module's sections
 * and its diagram, and the page that changes a table by hand.
 */
export default function DataScreen(props: AppWindowProps) {
  const t = useDeliverableTranslate(dataMessages);
  const { navigate, path } = props;
  const editing = editorOf(path);
  const tablePath = (group: string | null, id?: string) =>
    `/tables/${encodeURIComponent(group ?? NO_GROUP)}${id ? `/${encodeURIComponent(id)}` : ""}`;
  if (editing) {
    return (
      <TableEditor
        key={`${editing.id ?? ""}@${editing.group ?? ""}`}
        t={t}
        id={editing.id}
        group={editing.group}
        onClose={() => navigate(path.split("?")[0] ?? "/")}
        onSection={(section) => navigate(`/${section}`)}
        onSaved={(id, group) => navigate(tablePath(group, id))}
      />
    );
  }
  return (
    <DeliverableWindow
      {...props}
      view={dataView}
      t={t}
      kinds={KINDS}
      onCreate={(_, group) => navigate(`${tablePath(group)}?new=1`)}
      onEdit={(_, group, id) => navigate(`${tablePath(group, id)}?edit=1`)}
    />
  );
}
