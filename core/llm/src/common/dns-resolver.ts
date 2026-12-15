import { lookup } from "node:dns/promises";
import type { HostResolver } from "./ssrf.ts";

/** Production resolver: all the addresses of the name (the only file that touches the DNS network). */
export const systemHostResolver: HostResolver = async (hostname) =>
  (await lookup(hostname, { all: true, verbatim: true })).map((entry) => entry.address);
