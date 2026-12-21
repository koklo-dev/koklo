import type { ModuleHost } from "@koklo/shell";
import type { Messages } from "../app/labels.ts";

/** What a failed comment or answer says, in the person's language: the server's own reason when the module has a text for it. */
export function commentErrorText(host: Pick<ModuleHost, "errorOf">, m: Messages) {
  return (error: unknown): string => {
    const known = host.errorOf(error);
    switch (known?.key) {
      case "idea.error.commentEmpty":
        return m["idea.error.commentEmpty"]();
      case "idea.error.commentRate":
      case "kit.error.rateLimited":
        return m["idea.error.commentRate"]({ seconds: Number(known.params.seconds ?? 60) });
      case "idea.error.notPublished":
        return m["idea.error.notPublished"]();
      case "idea.error.pageNotShared":
        return m["idea.error.pageNotShared"]();
      case "idea.error.clientOnly":
        return m["idea.error.clientOnly"]();
      default:
        return m["idea.error.commentFailed"]();
    }
  };
}
