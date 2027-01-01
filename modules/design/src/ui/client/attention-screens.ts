import { bindMessages, type ClientAttentionItem } from "@koklo/kit";
import { CLIENT_SCREENS, clientScreenPath } from "../../domain/address.ts";
import { designMessages } from "../../messages.ts";

/** The part of `design.clientScreens` that tells what waits for her. */
interface Seen {
  readonly shared: boolean;
  readonly canValidate?: boolean;
  readonly counts?: { readonly toValidate: number };
  readonly next?: { readonly id: string; readonly title: string } | null;
}

/**
 * What the desktop's "waiting for your opinion" card says of her screens (KO-808): while screens wait for her
 * validation, one line that counts them and opens the first one (or the list, when several wait). Nothing for a Viewer,
 * nor before the team validated the list.
 */
export default function screensAttention(output: unknown, locale: string): ClientAttentionItem[] {
  const read = output as Seen | null;
  const count = read?.counts?.toValidate ?? 0;
  if (!read?.shared || !read.canValidate || count === 0) return [];
  const m = bindMessages(designMessages, locale);
  const next = read.next ?? null;
  return [
    {
      id: "design-screens",
      path: count === 1 && next ? clientScreenPath(next.id) : CLIENT_SCREENS,
      title:
        count === 1 && next
          ? m["design.clientScreens.attentionOne"]({ title: next.title })
          : m["design.clientScreens.attention"]({ count }),
      detail: m["design.clientScreens.attentionDetail"](),
      icon: "devices",
      action: m["design.clientScreens.attentionAction"](),
    },
  ];
}
