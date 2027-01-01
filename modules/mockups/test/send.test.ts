import { type OperationContext, runOperation } from "@koklo/kit";
import { describe, expect, it, vi } from "vitest";
import { missingSupports, sendToClient } from "../src/operations/send.ts";
import { FIN_SUPPORTS } from "./fin.ts";

const PROJECT = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
const AWA = "5d2f1b7e-0c4a-4e8b-9f3a-1b2c3d4e5f60";

/**
 * S-05 drawn (revision 2) on `drawn`, the supports of board FinMaquettes (phone and desktop, both validated by the
 * client), the Design's `design.markScreenSent` answered as the Design would from `state`, and the bell.
 */
function contextOf(
  options: {
    drawn?: ("phone" | "desktop")[] | null;
    /** She had validated an earlier revision (KO-808). */
    validatedBefore?: boolean;
    state?: "to_review" | "with_client" | "validated";
    team?: boolean;
    system?: boolean;
  } = {},
) {
  const drawn = options.drawn === undefined ? ["phone", "desktop"] : options.drawn;
  const state = options.state ?? "to_review";
  const notify = vi.fn(async () => 1);
  const call = vi.fn(async (operation: string) => {
    switch (operation) {
      case "design.supports":
        return { supports: FIN_SUPPORTS };
      case "design.markScreenSent":
        if (state === "validated") throw new Error("validated");
        return { title: "Vos coordonnées", changed: state === "to_review" };
      case "projects.people":
        return { clients: [{ name: "Marie Lefèvre", role: null }] };
      default:
        throw new Error(`Unexpected ${operation}`);
    }
  });
  const ctx = {
    organizationId: "org",
    projectId: PROJECT,
    actor: options.system ? { kind: "system" } : { kind: "person", userId: AWA },
    can: async (permission: string) => permission !== "team.members" || options.team !== false,
    call,
    emit: vi.fn(async () => undefined),
    people: { names: async () => new Map([[AWA, "Awa Diallo"]]), notify },
    spec: {
      list: async (kind: string) =>
        kind === "mockups.mockup" && drawn
          ? [
              {
                key: "S-05",
                version: 2,
                data: {
                  screen: "S-05",
                  revision: 2,
                  supports: drawn,
                  ...(options.validatedBefore
                    ? {
                        validated: {
                          by: "marie",
                          at: "2027-02-06T10:00:00.000Z",
                          revision: 1,
                          supports: drawn,
                        },
                      }
                    : {}),
                },
              },
            ]
          : [],
    },
  } as unknown as OperationContext;
  return { ctx, call, notify };
}

const input = { projectId: PROJECT, screenId: "S-05" };

describe("mockups.sendToClient: the team sends a reviewed screen to Marie (KO-806)", () => {
  it("moves S-05 drawn on phone and desktop to with_client through the Design, and tells Marie", async () => {
    const { ctx, call, notify } = contextOf();
    const out = await runOperation(sendToClient, input, ctx);
    expect(out).toEqual({
      screen: "S-05",
      revision: 2,
      state: "with_client",
      changed: true,
      notified: 1,
      client: "Marie",
    });
    expect(call).toHaveBeenCalledWith("design.markScreenSent", input);
    expect(notify).toHaveBeenCalledWith({
      to: { holding: "design.validate" },
      app: "idea",
      path: "/design/ecrans/S-05",
      message: {
        key: "mockups.notice.sent",
        params: { person: "Awa", named: "yes", title: "Vos coordonnées" },
      },
      detail: { key: "mockups.notice.sentDetail", params: {} },
    });
    expect(sendToClient.effect).toBe("irreversible");
    expect(sendToClient.log?.({ input, output: out })).toEqual({
      key: "mockups.log.sent",
      params: { screen: "S-05", revision: 2 },
    });
  });

  it("refuses S-05 drawn on the phone only while the client validates on the desktop too, with the reason", async () => {
    const { ctx, call, notify } = contextOf({ drawn: ["phone"] });
    await expect(runOperation(sendToClient, input, ctx)).rejects.toMatchObject({
      messageKey: "mockups.error.supportsMissing",
      params: { id: "S-05", support: "desktop", others: 0 },
    });
    expect(call).not.toHaveBeenCalledWith("design.markScreenSent", expect.anything());
    expect(notify).not.toHaveBeenCalled();
  });

  it("sends back a screen she had validated, redrawn since, and tells her it comes back (KO-808)", async () => {
    const { ctx, notify } = contextOf({ validatedBefore: true });
    const out = await runOperation(sendToClient, input, ctx);
    expect(out).toMatchObject({ state: "with_client", changed: true });
    expect(notify).toHaveBeenCalledWith(
      expect.objectContaining({
        message: {
          key: "mockups.notice.resent",
          params: { person: "Awa", named: "yes", title: "Vos coordonnées" },
        },
      }),
    );
  });

  it("does not tell Marie twice for a screen already with her", async () => {
    const { ctx, notify } = contextOf({ state: "with_client" });
    const out = await runOperation(sendToClient, input, ctx);
    expect(out.changed).toBe(false);
    expect(notify).not.toHaveBeenCalled();
    expect(sendToClient.log?.({ input, output: out })).toBeNull();
  });

  it("refuses a screen not drawn, the client, and a system call", async () => {
    await expect(
      runOperation(sendToClient, input, contextOf({ drawn: null }).ctx),
    ).rejects.toMatchObject({ messageKey: "mockups.error.notDrawn" });
    await expect(
      runOperation(sendToClient, input, contextOf({ team: false }).ctx),
    ).rejects.toMatchObject({ messageKey: "mockups.error.teamOnly" });
    await expect(
      runOperation(sendToClient, input, contextOf({ system: true }).ctx),
    ).rejects.toBeTruthy();
  });
});

describe("missingSupports", () => {
  it("names the kept supports the client validates on that are not drawn, main first", () => {
    expect(missingSupports(FIN_SUPPORTS, ["phone", "desktop"])).toEqual([]);
    expect(missingSupports(FIN_SUPPORTS, ["desktop"])).toEqual(["phone"]);
    expect(missingSupports(FIN_SUPPORTS, [])).toEqual(["phone", "desktop"]);
    expect(
      missingSupports(
        FIN_SUPPORTS.map((support) => ({ ...support, clientValidates: support.id === "phone" })),
        ["phone"],
      ),
    ).toEqual([]);
  });
});
