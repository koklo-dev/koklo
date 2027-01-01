import { bindMessages, type MessageCatalog } from "@koklo/kit";
import { useFormat } from "@koklo/ui";
import { useMemo } from "react";
import { type DeliverableTranslate, deliverableTranslate } from "./view.ts";

/**
 * A module's catalog (`import * as dataMessages from "./generated/paraglide/messages/_index.js"`) as the window's `t`,
 * in the reader's language: `t={useDeliverableTranslate(dataMessages)}`.
 */
export function useDeliverableTranslate(messages: MessageCatalog): DeliverableTranslate {
  const { locale } = useFormat();
  return useMemo(() => deliverableTranslate(bindMessages(messages, locale)), [messages, locale]);
}
