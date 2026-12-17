import type { AiKeySaved } from "@koklo/contract";
import { AiKeyStep } from "../account/ai-key-step.tsx";
import { ReadyStep } from "../account/ready-step.tsx";

/** The boards' person: Awa Diallo, who has just created Atelier Lumière. */
const AWA = { name: "Awa Diallo", email: "awa@atelier-lumiere.fr" };

/** The sentence the API gives for a refused Anthropic key (`kit.aiKey.refused`), as FinMiseEnRouteCleRefusee shows it. */
const REFUSED =
  "Anthropic refuse cette clé. Vérifiez qu’elle est copiée en entier, ou créez-en une nouvelle.";

/** A check without an API: a key that contains `refused` is refused, any other one works. */
async function checkWithout(apiKey: string): Promise<AiKeySaved> {
  if (apiKey.includes("refused")) return { ok: false, reason: "refused", message: REFUSED };
  return {
    ok: true,
    model: "claude-sonnet-5-5",
    sentence: "I am ready to help.",
    credential: {
      provider: "anthropic",
      hint: apiKey.slice(-4),
      defaultModel: null,
      baseUrl: null,
      invalidated: false,
      updatedAt: "2026-03-03T14:30:00.000Z",
    },
  };
}

/**
 * /dev/ai-key, development only: the step without an API, to compare with FinMiseEnRouteIA (`?state=idle`, the
 * default), FinMiseEnRouteCleRefusee and FinMiseEnRouteCleOK (the browser types a key; one that contains `refused` is
 * refused), and the ready screen FinMiseEnRoutePrete (`?state=ready`). `?fail=1` makes the check fail.
 */
export function AiKeyPage() {
  const query = new URLSearchParams(window.location.search);
  if (query.get("state") === "ready") {
    return (
      <ReadyStep
        person={AWA}
        organization={{ name: "Atelier Lumière", logo: null, logoColor: null }}
        recap={{
          email: AWA.email,
          languageAndTime: "Français · Paris",
          address: "koklo.app/atelier-lumiere",
          ai: "Anthropic",
        }}
        onOpen={() => {
          document.title = "desktop";
        }}
      />
    );
  }
  return (
    <AiKeyStep
      person={AWA}
      onSave={async (values) => {
        if (query.get("fail")) throw new Error("unreachable");
        return checkWithout(values.apiKey);
      }}
      onLater={() => {
        document.title = "later";
      }}
      onFinish={() => {
        document.title = "finished";
      }}
    />
  );
}
