import { isRequestId, newRequestId, REQUEST_ID_HEADER } from "@koklo/kit";
import type { Context, MiddlewareHandler } from "hono";
import { logger, requestScope } from "./logger.ts";

const log = logger.child({ component: "http" });

/** Sets a header on the response, copying it first when its headers are frozen (a fetched or redirect response). */
function echo(c: Context, requestId: string): void {
  try {
    c.res.headers.set(REQUEST_ID_HEADER, requestId);
  } catch {
    c.res = new Response(c.res.body, c.res);
    c.res.headers.set(REQUEST_ID_HEADER, requestId);
  }
}

/** The id in the address of an invitation is its secret: a log line names the route, never the id. */
export const loggablePath = (path: string): string =>
  path.replace(/^\/api\/invitations\/[^/]+/, "/api/invitations/:id");

/**
 * Correlation ids (KO-028): each request keeps the id the screen sent in `koklo-request-id`, or gets a new one, and
 * the response echoes it. Every log line written while the request is served carries it (`request_id`), and so does
 * the span of each operation call (`koklo.request_id`), so the code an error state shows leads to the trace.
 */
export function requestIds(): MiddlewareHandler {
  return async (c, next) => {
    const sent = c.req.header(REQUEST_ID_HEADER);
    const requestId = isRequestId(sent) ? sent : newRequestId();
    await requestScope.run(requestId, async () => {
      await next();
      if (c.res.status >= 500) {
        log.error(
          { method: c.req.method, path: loggablePath(c.req.path), status: c.res.status },
          "request failed",
        );
      }
    });
    echo(c, requestId);
  };
}
