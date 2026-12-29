import { bindMessages, type ClientAttentionItem } from "@koklo/kit";
import { functionalMessages } from "../../messages.ts";
import { CLIENT_HOME } from "./address.ts";

/** The part of `functional.clientSpec` that tells what waits for her. */
interface Seen {
  readonly version: string | null;
  readonly canValidate: boolean;
  readonly groups: readonly { readonly state: string }[];
}

/**
 * What the desktop's "waiting for your opinion" card says (KO-507): while the version waits for her validation and a
 * group is left, one line naming the version and how many groups she validated, opening the list of groups. Nothing once
 * every group is validated, or for a Viewer (the desktop does not even ask her: `functional.validate`).
 */
export default function functionalAttention(
  output: unknown,
  locale: string,
): ClientAttentionItem[] {
  const spec = output as Seen | null;
  if (!spec?.version || !spec.canValidate) return [];
  const validated = spec.groups.filter((group) => group.state === "validated").length;
  if (spec.groups.length === 0 || validated === spec.groups.length) return [];
  const m = bindMessages(functionalMessages, locale);
  return [
    {
      id: "functional-validate",
      path: CLIENT_HOME,
      title: m["functional.client.attention"]({ version: spec.version }),
      detail: m["functional.client.attentionDetail"]({ validated, total: spec.groups.length }),
      icon: "checklist",
      action: m["functional.client.attentionAction"](),
    },
  ];
}
