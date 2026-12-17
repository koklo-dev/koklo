import type { Me } from "@koklo/contract";
import { interfaceLanguage } from "@koklo/kit";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { orpc } from "../lib/api.ts";
import { useMessages } from "../lib/i18n.tsx";
import { cityOf } from "../lib/time-zones.ts";
import { AiKeyStep, type SavedAiKey } from "./ai-key-step.tsx";
import { providerName } from "./ai-providers.ts";
import { nativeName } from "./language-step.tsx";
import { DEFAULT_HOST } from "./organization-step.tsx";
import { ReadyStep } from "./ready-step.tsx";

/**
 * The AI key step with its call (KO-104): `settings.setAiKey` tries the key with a test sentence and saves it only if
 * it works, then the ready screen lists what is set up. "Plus tard" and "Ouvrir mon bureau" both call `onDone`: the
 * gate opens the desktop and puts the focus there.
 */
export function SetupAi({ me, onDone }: { me: Me; onDone: () => void }) {
  const m = useMessages();
  const save = useMutation(orpc.settings.setAiKey.mutationOptions());
  const [ready, setReady] = useState<SavedAiKey | null>(null);
  const organization =
    me.organizations.find((org) => org.id === me.activeOrganizationId) ?? me.organizations[0];
  if (!organization) return null;
  if (!ready) {
    return (
      <AiKeyStep
        person={me.user}
        onSave={(values) => save.mutateAsync(values)}
        onLater={onDone}
        onFinish={setReady}
      />
    );
  }
  const language = interfaceLanguage(me.preferences.locale ?? "") ?? "";
  const zone = me.preferences.timeZone;
  return (
    <ReadyStep
      person={me.user}
      organization={organization}
      recap={{
        email: me.user.email,
        languageAndTime: [language ? nativeName(language) : "", zone ? cityOf(zone) : ""]
          .filter(Boolean)
          .join(" · "),
        address: `${window.location.host || DEFAULT_HOST}/${organization.slug}`,
        ai: providerName(ready.provider, m),
      }}
      onOpen={onDone}
    />
  );
}
