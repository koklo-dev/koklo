import type { SidebarSectionProps } from "@koklo/kit";
import { DeliverableClientSection, useDeliverableTranslate } from "@koklo/shell";
import { architectureMessages } from "../../messages.ts";
import { architectureView } from "../app/view.ts";

/**
 * `Comment l’agence le construit` in her `Votre projet` sidebar (KO-1310): `L’architecture` once a version holding the
 * Architecture deliverable frozen is handed to her and Koklo wrote its summary; nothing before.
 */
export default function ArchitectureClientSummarySidebar(props: SidebarSectionProps) {
  const t = useDeliverableTranslate(architectureMessages);
  return <DeliverableClientSection {...props} view={architectureView} t={t} />;
}
