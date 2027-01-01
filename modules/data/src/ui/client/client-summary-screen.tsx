import {
  type AppWindowProps,
  DeliverableClientScreen,
  useDeliverableTranslate,
} from "@koklo/shell";
import { dataMessages } from "../../messages.ts";
import { dataView } from "../app/view.ts";

/**
 * `Votre projet › Comment l’agence le construit › Vos données` (KO-1307, board FinMarieDonnees): the plain-language
 * summary of the Data the client reads for information, and the team's document read only, drawn by the shell's
 * `DeliverableClientScreen` from `data.clientSummary`.
 */
export default function DataClientSummaryScreen(props: AppWindowProps) {
  const t = useDeliverableTranslate(dataMessages);
  return <DeliverableClientScreen {...props} view={dataView} t={t} />;
}
