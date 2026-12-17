import { Button, ErrorState } from "@koklo/ui";
import { useMessages, type WebMessageKey } from "../../lib/i18n.tsx";
import "./org-widgets.css";

/** A card whose data could not be loaded: what failed and the way to try again, never an empty or a quiet card. */
export function OrgError({ message, retry }: { message: WebMessageKey; retry(): void }) {
  const m = useMessages();
  return (
    <div className="org-widget">
      <ErrorState
        title={m[message]()}
        action={
          <Button size="sm" onClick={retry}>
            {m["web.org.error.retry"]()}
          </Button>
        }
      />
    </div>
  );
}
