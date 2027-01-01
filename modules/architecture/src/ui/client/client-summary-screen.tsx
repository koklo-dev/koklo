import {
  type AppWindowProps,
  DeliverableClientScreen,
  useDeliverableTranslate,
} from "@koklo/shell";
import { architectureMessages } from "../../messages.ts";
import { architectureView } from "../app/view.ts";

/**
 * `Votre projet › Comment l’agence le construit › L’architecture` (KO-1310): the plain-language summary of the
 * architecture the client reads for information, and the team's document read only, drawn by the shell's
 * `DeliverableClientScreen` from `architecture.clientSummary`.
 */
export default function ArchitectureClientSummaryScreen(props: AppWindowProps) {
  const t = useDeliverableTranslate(architectureMessages);
  return <DeliverableClientScreen {...props} view={architectureView} t={t} />;
}
