import { bindMessages, type ClientAttentionItem } from "@koklo/kit";
import { functionalMessages } from "../../messages.ts";
import { CLIENT_CHANGES, CLIENT_HOME } from "./address.ts";

/** The part of `functional.clientSpec` that tells what waits for her. */
interface Seen {
  readonly version: string | null;
  readonly canValidate: boolean;
  /** Every group validated and she may sign (KO-605); absent from an older reading. */
  readonly canSign?: boolean;
  readonly groups: readonly { readonly state: string }[];
  /** What changes from the version she signed (KO-608); absent from an older reading. */
  readonly whatChanges?: { readonly total: number; readonly validated: number } | null;
}

/**
 * What the desktop's "waiting for your opinion" card says (KO-507): while the version waits for her validation and a
 * group is left, one line naming the version and how many groups she validated, opening the list of groups. Nothing once
 * every group is validated, or for a Viewer (the desktop does not even ask her: `functional.validate`); once every group is
 * validated and she may sign, one line to sign the version instead (KO-605). For a version handed to her after a signed
 * one, the line says how many changes wait for her and opens "Ce qui change" (KO-608, board FinMarieCeQuiChangeBureau).
 */
export default function functionalAttention(
  output: unknown,
  locale: string,
): ClientAttentionItem[] {
  const spec = output as Seen | null;
  if (!spec?.version || !spec.canValidate) return [];
  const m = bindMessages(functionalMessages, locale);
  if (spec.canSign) {
    return [
      {
        id: "functional-sign",
        path: CLIENT_HOME,
        title: m["functional.client.attentionSign"]({ version: spec.version }),
        detail: m["functional.client.attentionSignDetail"](),
        icon: "signature",
        action: m["functional.client.attentionSignAction"](),
      },
    ];
  }
  const changes = spec.whatChanges;
  if (changes) {
    const waiting = changes.total - changes.validated;
    if (waiting > 0) {
      return [
        {
          id: "functional-changes",
          path: CLIENT_CHANGES,
          title: m["functional.changes.attention"](),
          detail: m["functional.changes.attentionDetail"]({ count: waiting }),
          icon: "difference",
          action: m["functional.changes.attentionAction"](),
        },
      ];
    }
  }
  const validated = spec.groups.filter((group) => group.state === "validated").length;
  if (spec.groups.length === 0 || validated === spec.groups.length) return [];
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
