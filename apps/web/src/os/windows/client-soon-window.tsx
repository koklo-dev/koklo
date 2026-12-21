import { useMessages } from "../../lib/i18n.tsx";

/**
 * What an app of a later stage shows once its stage is reached and the module that gives it has not landed yet: the
 * same words as before, never an empty window. Replaced by the module's own shared view when it declares one.
 */
export default function ClientSoonWindow() {
  const m = useMessages();
  return (
    <div className="stack" role="status">
      <h2>{m["web.clientDesktop.soon.title"]()}</h2>
      <p className="muted">{m["web.clientDesktop.soon.text"]()}</p>
    </div>
  );
}
