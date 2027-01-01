import { DELIVERABLE_NO_GROUP } from "@koklo/kit";

/**
 * Where a deliverable's window is: `/<section>/<group>/<item>` (`-` for the items in no group), then what belongs to
 * the page: `page` (a group's page), `q` and `found` (the search and its page), `view=yaml`.
 */
export interface DeliverableAddress {
  readonly section?: string | undefined;
  readonly group?: string | undefined;
  readonly item?: string | undefined;
  readonly page: number;
  readonly query: string;
  readonly found: number;
  readonly yaml: boolean;
}

const pageOf = (value: string | null) => {
  const number = Number.parseInt(value ?? "", 10);
  return Number.isFinite(number) && number > 0 ? number : 1;
};

const decode = (part: string | undefined) => {
  if (part === undefined || part === "") return undefined;
  try {
    return decodeURIComponent(part);
  } catch {
    return undefined;
  }
};

export function readDeliverableAddress(path: string): DeliverableAddress {
  const [route = "", search = ""] = path.split("?");
  const [section, group, item] = route.split("/").filter(Boolean).map(decode);
  const query = new URLSearchParams(search);
  return {
    section,
    group,
    item,
    page: pageOf(query.get("page")),
    query: query.get("q") ?? "",
    found: pageOf(query.get("found")),
    yaml: query.get("view") === "yaml",
  };
}

export function deliverablePath(address: Partial<DeliverableAddress>): string {
  const parts = [address.section, address.section ? address.group : undefined]
    .concat(address.section && address.group ? [address.item] : [])
    .filter((part): part is string => part !== undefined && part !== "")
    .map(encodeURIComponent);
  const query = new URLSearchParams();
  if (address.page && address.page > 1) query.set("page", String(address.page));
  if (address.query) query.set("q", address.query);
  if (address.found && address.found > 1) query.set("found", String(address.found));
  if (address.yaml) query.set("view", "yaml");
  const search = query.toString();
  return `/${parts.join("/")}${search ? `?${search}` : ""}`;
}

/** The group segment of an item: its group, or `-` when it is in none. */
export const groupSegment = (group: string | null | undefined) => group ?? DELIVERABLE_NO_GROUP;
