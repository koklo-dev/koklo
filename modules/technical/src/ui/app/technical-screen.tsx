import { type AppWindowProps, DeliverableWindow, useDeliverableTranslate } from "@koklo/shell";
import { technicalMessages } from "../../messages.ts";
import { technicalView } from "./view.ts";

/**
 * The Technical app (KO-1308, boards FinTechnique and FinTechniqueEnv): the engine's window (one window, one block) with
 * the module's sections, its lists and their sheets, Koklo's proposal and the client's summary.
 */
export default function TechnicalScreen(props: AppWindowProps) {
  const t = useDeliverableTranslate(technicalMessages);
  return <DeliverableWindow {...props} view={technicalView} t={t} />;
}
