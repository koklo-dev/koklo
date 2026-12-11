import { projects, specChanges } from "@koklo/db";
import { verifyWebhookSignature } from "@koklo/github";
import type { KokloEvent } from "@koklo/sync";
import { readSyncStatus } from "@koklo/sync";
import { RPCHandler } from "@orpc/server/fetch";
import { and, asc, eq, gt, inArray } from "drizzle-orm";
import { Hono } from "hono";
import { streamSSE } from "hono/streaming";
import { z } from "zod";
import type { ApiDeps } from "./deps.ts";
import { router } from "./router.ts";

const HEARTBEAT_MS = 25_000;
const REPLAY_LIMIT = 1_000;

export function createApp(deps: ApiDeps): Hono {
  const app = new Hono();
  const rpc = new RPCHandler(router);

  app.get("/health", (c) => c.json({ ok: true }));

  app.all("/rpc/*", async (c) => {
    const { matched, response } = await rpc.handle(c.req.raw, {
      prefix: "/rpc",
      context: { deps, actor: deps.actorOf(c.req.raw) },
    });
    return matched ? c.newResponse(response.body, response) : c.notFound();
  });

  /**
   * Flux temps réel : `GET /events?projects=<id>,<id>`. Un seul flux par onglet, quel que soit le nombre de fenêtres.
   * À la reconnexion, le navigateur renvoie `Last-Event-ID` (numéro de modification) et reçoit ce qu'il a manqué.
   */
  app.get("/events", async (c) => {
    if (!deps.actorOf(c.req.raw)) return c.text("Non connecté", 401);
    const ids = z
      .array(z.uuid())
      .min(1)
      .max(20)
      .safeParse((c.req.query("projects") ?? "").split(",").filter(Boolean));
    if (!ids.success) return c.text("Paramètre projects invalide", 400);
    const lastHeader = c.req.header("last-event-id") ?? c.req.query("lastEventId");
    const lastEventId = Number.isSafeInteger(Number(lastHeader)) ? Number(lastHeader ?? 0) : 0;

    return streamSSE(c, async (stream) => {
      const buffer: KokloEvent[] = [];
      let live = false;
      let sentUpTo = lastEventId;
      const send = async (event: KokloEvent) => {
        if (event.type === "entity.changed") {
          if (event.changeId <= sentUpTo) return;
          sentUpTo = event.changeId;
          await stream.writeSSE({
            id: String(event.changeId),
            event: event.type,
            data: JSON.stringify(event),
          });
        } else {
          await stream.writeSSE({ event: event.type, data: JSON.stringify(event) });
        }
      };
      const unsubscribers = ids.data.map((projectId) =>
        deps.hub.subscribe(projectId, (event) => {
          if (live) void send(event).catch(() => undefined);
          else buffer.push(event);
        }),
      );
      stream.onAbort(() => {
        for (const unsubscribe of unsubscribers) unsubscribe();
      });

      if (lastEventId > 0) {
        const missed = await deps.db
          .select()
          .from(specChanges)
          .where(and(inArray(specChanges.projectId, ids.data), gt(specChanges.id, lastEventId)))
          .orderBy(asc(specChanges.id))
          .limit(REPLAY_LIMIT);
        for (const change of missed) {
          await send({
            type: "entity.changed",
            projectId: change.projectId,
            changeId: change.id,
            kind: change.kind,
            key: change.key,
            version: change.version,
            deleted: change.op === "delete",
            origin: change.origin,
          });
        }
        if (missed.length === REPLAY_LIMIT) await stream.writeSSE({ event: "reset", data: "{}" });
      }
      for (const projectId of ids.data) await send(await readSyncStatus(deps.db, projectId));
      for (const event of buffer.splice(0)) await send(event);
      live = true;
      while (!stream.aborted) {
        await stream.sleep(HEARTBEAT_MS);
        if (!stream.aborted) await stream.write(": ping\n\n");
      }
    });
  });

  /** Push sur une branche suivie : synchronisation immédiate (import des modifications faites hors de Koklo). */
  app.post("/webhooks/github", async (c) => {
    const raw = new Uint8Array(await c.req.arrayBuffer());
    let valid = false;
    try {
      valid = verifyWebhookSignature({
        secret: deps.webhookSecret,
        rawBody: raw,
        header: c.req.header("x-hub-signature-256"),
      });
    } catch {
      return c.text("Secret des webhooks non configuré", 503);
    }
    if (!valid) return c.text("Signature invalide", 401);
    if (c.req.header("x-github-event") !== "push") return c.body(null, 204);
    const payload = JSON.parse(new TextDecoder().decode(raw)) as {
      ref?: string;
      repository?: { name?: string; owner?: { login?: string; name?: string } };
    };
    const branch = payload.ref?.startsWith("refs/heads/")
      ? payload.ref.slice("refs/heads/".length)
      : undefined;
    const owner = payload.repository?.owner?.login ?? payload.repository?.owner?.name;
    const name = payload.repository?.name;
    if (!branch || !owner || !name) return c.body(null, 204);
    const targets = await deps.db
      .select({ id: projects.id })
      .from(projects)
      .where(
        and(
          eq(projects.repoOwner, owner),
          eq(projects.repoName, name),
          eq(projects.branch, branch),
        ),
      );
    for (const target of targets) await deps.requestSync(target.id, { immediate: true });
    return c.body(null, 204);
  });

  return app;
}
