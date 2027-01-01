import type { SidebarSectionProps } from "@koklo/kit";
import { DeliverableClientSection, useDeliverableTranslate } from "@koklo/shell";
import { technicalMessages } from "../../messages.ts";
import { technicalView } from "../app/view.ts";

/**
 * `Comment l’agence le construit` in her `Votre projet` sidebar (KO-1308): `La technique` once a version holding the
 * Technical deliverable frozen is handed to her and Koklo wrote its summary; nothing before.
 */
export default function TechnicalClientSummarySidebar(props: SidebarSectionProps) {
  const t = useDeliverableTranslate(technicalMessages);
  return <DeliverableClientSection {...props} view={technicalView} t={t} />;
}
