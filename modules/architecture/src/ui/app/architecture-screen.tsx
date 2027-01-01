import { type AppWindowProps, DeliverableWindow, useDeliverableTranslate } from "@koklo/shell";
import { architectureMessages } from "../../messages.ts";
import { ArchitectureSchemaView } from "./schema.tsx";
import { architectureView } from "./view.ts";

const KINDS = { diagram: ArchitectureSchemaView };

/**
 * The Architecture app (KO-1310): the engine's window (one window, one block) with the module's sections, its schema,
 * its lists and their sheets, Koklo's proposal and the client's summary.
 */
export default function ArchitectureScreen(props: AppWindowProps) {
  const t = useDeliverableTranslate(architectureMessages);
  return <DeliverableWindow {...props} view={architectureView} t={t} kinds={KINDS} />;
}
