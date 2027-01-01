import type { SidebarSectionProps } from "@koklo/kit";
import { DeliverableClientSection, useDeliverableTranslate } from "@koklo/shell";
import { dataMessages } from "../../messages.ts";
import { dataView } from "../app/view.ts";

/**
 * `Comment l’agence le construit` in her `Votre projet` sidebar (KO-1307): `Vos données` once a version holding the
 * Data frozen is handed to her and Koklo wrote its summary; nothing before.
 */
export default function DataClientSummarySidebar(props: SidebarSectionProps) {
  const t = useDeliverableTranslate(dataMessages);
  return <DeliverableClientSection {...props} view={dataView} t={t} />;
}
