import { bindMessages, type ClientAttentionItem } from "@koklo/kit";
import { CLIENT_HOME } from "../../domain/address.ts";
import { designMessages } from "../../messages.ts";

/** The part of `design.clientSystem` that tells what waits for her. */
interface Seen {
  readonly state: string | null;
  readonly canValidate: boolean;
}

/**
 * What the desktop's "waiting for your opinion" card says (KO-703): while "La charte" waits for her validation, one line
 * that opens it. Nothing once she validated it, while a change she asked for waits for the team, or for a Viewer (the
 * desktop does not even ask her: `design.validate`).
 */
export default function designAttention(output: unknown, locale: string): ClientAttentionItem[] {
  const read = output as Seen | null;
  if (read?.state !== "to_validate" || !read.canValidate) return [];
  const m = bindMessages(designMessages, locale);
  return [
    {
      id: "design-system",
      path: CLIENT_HOME,
      title: m["design.client.attention"](),
      detail: m["design.client.attentionDetail"](),
      icon: "palette",
      action: m["design.client.attentionAction"](),
    },
  ];
}
