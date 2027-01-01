import {
  type AppWindowProps,
  DeliverableClientScreen,
  useDeliverableTranslate,
} from "@koklo/shell";
import { technicalMessages } from "../../messages.ts";
import { technicalView } from "../app/view.ts";

/**
 * `Votre projet › Comment l’agence le construit › La technique` (KO-1308, board FinMarieTechnique): the plain-language
 * summary of the technique the client reads for information, and the team's document read only, drawn by the shell's
 * `DeliverableClientScreen` from `technical.clientSummary`.
 */
export default function TechnicalClientSummaryScreen(props: AppWindowProps) {
  const t = useDeliverableTranslate(technicalMessages);
  return <DeliverableClientScreen {...props} view={technicalView} t={t} />;
}
