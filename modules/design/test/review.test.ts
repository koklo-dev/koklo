import {
  type KitSpecChange,
  type KitSpecVersion,
  type OperationContext,
  runOperation,
} from "@koklo/kit";
import { describe, expect, it, vi } from "vitest";
import { finCharteSystem, finProposedSystem } from "../src/demo/fin-design.ts";
import { cleanChangeText, clientSystemState, elisionOf } from "../src/domain/client.ts";
import type { DesignSystem } from "../src/domain/spec.ts";
import { clientSystem, requestSystemChange, validateSystem } from "../src/operations/client.ts";
import { getSystem, overview } from "../src/operations/read.ts";
import { acceptSystem, sendSystem } from "../src/operations/review.ts";
import { type UpdateSystemInput, updateSystem } from "../src/operations/update.ts";

const PROJECT = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
const LEA = "0b1c2d3e-4f50-4617-8899-aabbccddeeff";
const MARIE = "5d2f1b7e-0c4a-4e8b-9f3a-1b2c3d4e5f60";
const NAMES: Record<string, string> = { [LEA]: "Léa Martin", [MARIE]: "Marie Lefèvre" };

/** What the team holds (Léa, a Designer) and what the client holds (Marie): the space templates' grants. */
const TEAM = ["design.read", "design.write", "team.members"];
const CLIENT = ["design.read", "design.validate"];

interface Stored {
  key: string;
  version: number;
  data: Record<string, unknown>;
}

/** One project's Design and its change requests, kept in memory and shared by the team's and the client's calls. */
function world(system?: DesignSystem, versions: readonly KitSpecVersion[] = []) {
  const store: Stored[] = system
    ? [{ key: "system", version: 1, data: system as unknown as Record<string, unknown> }]
    : [];
  const requests: Record<string, unknown>[] = [];
  const notices: unknown[] = [];
  const writes: KitSpecChange[] = [];
  const as = (userId: string, permissions: readonly string[]) =>
    ({
      organizationId: "org",
      spaceId: "11111111-1111-4111-8111-111111111111",
      projectId: PROJECT,
      actor: { kind: "person", userId },
      can: async (permission: string) => permissions.includes(permission),
      t: (key: string) => key,
      call: async () => {
        throw new Error("not served");
      },
      people: {
        names: async (ids: readonly string[]) =>
          new Map(ids.filter((id) => NAMES[id]).map((id) => [id, NAMES[id] as string])),
        organizationName: async () => "Atelier Lumière",
        notify: vi.fn(async (notice: unknown) => {
          notices.push(notice);
          return 1;
        }),
      },
      spec: {
        list: async (kind: string) =>
          kind === "design.system" ? store.map((item) => ({ ...item })) : [],
        versions: async () => versions,
        write: async (change: KitSpecChange) => {
          writes.push(change);
          const item = store[0];
          if (change.op !== "update" || !item) throw new Error("unexpected write");
          if (item.version !== change.baseVersion) throw new Error("conflict");
          item.data = { ...change.data };
          item.version += 1;
          return { key: item.key, version: item.version };
        },
      },
      db: {
        select: async () => [],
        unscoped: () => ({
          tryLock: async () => true,
          select: async () => requests.map((row) => ({ ...row })),
          insert: async (_table: unknown, row: Record<string, unknown>) => {
            const inserted = {
              id: `00000000-0000-4000-8000-00000000000${requests.length + 1}`,
              createdAt: new Date(),
              ...row,
            };
            requests.push(inserted);
            return inserted;
          },
        }),
      },
    }) as unknown as OperationContext;
  return {
    lea: () => as(LEA, TEAM),
    marie: () => as(MARIE, CLIENT),
    system: () => store[0]?.data as unknown as DesignSystem | undefined,
    requests,
    notices,
    writes,
  };
}

const input = { projectId: PROJECT };

describe("the team accepts and sends the design system (KO-703)", () => {
  it("accepts a proposal with who and when, then sends it to the client and tells her", async () => {
    const w = world(finProposedSystem());
    const accepted = await runOperation(acceptSystem, input, w.lea());
    expect(accepted.system).toMatchObject({
      state: "accepted",
      accepted: { by: LEA, name: "Léa Martin" },
      sent: null,
    });
    await expect(runOperation(acceptSystem, input, w.lea())).rejects.toMatchObject({
      messageKey: "design.error.alreadyAccepted",
    });
    const sent = await runOperation(sendSystem, input, w.lea());
    expect(w.system()?.sent?.by).toBe(LEA);
    expect(sent.sentAt).toBe(w.system()?.sent?.at);
    expect(w.notices).toEqual([
      {
        to: { holding: "design.validate" },
        app: "idea",
        path: "/design/charte",
        message: {
          key: "design.notice.systemSent",
          params: { person: "Léa Martin", named: "yes" },
        },
        detail: { key: "design.notice.systemSentDetail", params: {} },
      },
    ]);
    // Already with her and nothing asked: it is not sent twice.
    await expect(runOperation(sendSystem, input, w.lea())).rejects.toMatchObject({
      messageKey: "design.error.alreadySent",
    });
    expect(acceptSystem.log?.({ input, output: accepted })).toEqual({
      key: "design.log.systemAccepted",
      params: {},
    });
  });

  it("refuses to send a proposal not accepted yet, and to accept nothing", async () => {
    const w = world(finProposedSystem());
    await expect(runOperation(sendSystem, input, w.lea())).rejects.toMatchObject({
      messageKey: "design.error.notAccepted",
    });
    await expect(runOperation(acceptSystem, input, world().lea())).rejects.toMatchObject({
      messageKey: "design.error.noSystem",
    });
  });

  // The permissions themselves (design.write to accept and send) are the platform's check: see the API's tests.
  it("is the agency's: the client side may not accept, nor read the team's page", async () => {
    const w = world(finProposedSystem());
    await expect(runOperation(acceptSystem, input, w.marie())).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(runOperation(getSystem, input, w.marie())).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(runOperation(overview, input, w.marie())).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    expect(w.writes).toEqual([]);
  });
});

/** A system accepted by Léa and sent to Marie on 4 Feb. */
async function sentWorld() {
  const w = world(finProposedSystem());
  await runOperation(acceptSystem, input, w.lea());
  await runOperation(sendSystem, input, w.lea());
  w.notices.length = 0;
  return w;
}

describe("Marie reads La charte and validates it (KO-703)", () => {
  it("gives her nothing before it is sent", async () => {
    const w = world(finProposedSystem());
    expect(await runOperation(clientSystem, input, w.marie())).toMatchObject({
      state: null,
      system: null,
      canValidate: false,
    });
  });

  it("gives her the colours, the texts and the components in her words, never Koklo's reasons", async () => {
    const w = await sentWorld();
    const read = await runOperation(clientSystem, input, w.marie());
    expect(read).toMatchObject({
      state: "to_validate",
      sent: { by: "Léa Martin" },
      validated: null,
      canValidate: true,
      canRequest: true,
      agency: { name: "Atelier Lumière", elide: "yes" },
    });
    expect(read.system?.colors[0]).toEqual({
      name: "Prune",
      value: "#4A2545",
      usage: "Repris du logo du salon",
    });
    expect(read.system?.typography.titles.font).toBe("Fraunces");
    expect(read.system?.typography.sample?.title).toBe("Choisissez un créneau");
    expect(read.system?.components[0]).toEqual({
      name: "Bouton principal",
      role: "L’action de l’écran",
    });
    expect(JSON.stringify(read)).not.toContain("Le prune vient du logo");
    // The team reads the same page and may not validate it.
    expect(await runOperation(clientSystem, input, w.lea())).toMatchObject({
      canValidate: false,
      canRequest: false,
    });
  });

  it("validates it in her name: step 3 done, the team told, and only once", async () => {
    const w = await sentWorld();
    const out = await runOperation(validateSystem, input, w.marie());
    expect(w.system()).toMatchObject({
      state: "validated",
      validated: { by: MARIE, at: out.validatedAt },
    });
    expect(w.notices).toEqual([
      {
        to: { holding: "design.write" },
        app: "design",
        path: "/system",
        message: {
          key: "design.notice.systemValidated",
          params: { person: "Marie Lefèvre", named: "yes" },
        },
        detail: { key: "design.notice.systemValidatedDetail", params: {} },
      },
    ]);
    expect(await runOperation(clientSystem, input, w.marie())).toMatchObject({
      state: "validated",
      validated: { by: "Marie Lefèvre", mine: true },
      canValidate: false,
    });
    const team = await runOperation(getSystem, input, w.lea());
    expect(team.system?.validated?.name).toBe("Marie Lefèvre");
    await expect(runOperation(validateSystem, input, w.marie())).rejects.toMatchObject({
      messageKey: "design.error.alreadyValidated",
    });
    await expect(runOperation(sendSystem, input, w.lea())).rejects.toMatchObject({
      messageKey: "design.error.alreadyValidated",
    });
  });

  it("is hers: the team cannot validate or ask for her, and nothing waits before it is sent", async () => {
    const w = await sentWorld();
    // Even holding design.validate besides, someone of the agency (design.write) is refused.
    const agency = { ...w.lea(), can: async () => true };
    await expect(runOperation(validateSystem, input, agency)).rejects.toMatchObject({
      messageKey: "design.error.clientOnly",
    });
    await expect(runOperation(validateSystem, input, w.lea())).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(
      runOperation(requestSystemChange, { projectId: PROJECT, text: "Plus de rose" }, agency),
    ).rejects.toMatchObject({ messageKey: "design.error.clientOnly" });
    const early = world(finProposedSystem());
    await expect(runOperation(validateSystem, input, early.marie())).rejects.toMatchObject({
      messageKey: "design.error.notWithClient",
    });
  });
});

describe("Marie asks for a change (KO-703)", () => {
  it("records her words, tells the team, shows it on their page, and it can be sent again", async () => {
    const w = await sentWorld();
    const text = "Un rose un peu plus soutenu,\ns’il vous plaît.\u200b";
    await runOperation(requestSystemChange, { projectId: PROJECT, text }, w.marie());
    expect(w.requests[0]).toMatchObject({
      projectId: PROJECT,
      revision: 1,
      userId: MARIE,
      text: "Un rose un peu plus soutenu,\ns’il vous plaît.",
    });
    expect(w.notices[0]).toMatchObject({
      to: { holding: "design.write" },
      app: "design",
      path: "/system",
      message: { key: "design.notice.systemChangeRequested" },
    });
    const hers = await runOperation(clientSystem, input, w.marie());
    expect(hers).toMatchObject({ state: "change_requested", canValidate: true, canRequest: false });
    expect(hers.changes).toEqual([
      expect.objectContaining({ author: "Marie Lefèvre", mine: true, open: true }),
    ]);
    await expect(
      runOperation(requestSystemChange, { projectId: PROJECT, text: "Encore" }, w.marie()),
    ).rejects.toMatchObject({ messageKey: "design.error.changeWaiting" });
    const team = await runOperation(getSystem, input, w.lea());
    expect(team.changes).toEqual([
      expect.objectContaining({ author: "Marie Lefèvre", open: true, revision: 1 }),
    ]);
    expect((await runOperation(overview, input, w.lea())).system?.changeRequested).toBe(true);
    // The team sends it again, later: her request is answered by the new sending.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.now() + 60_000);
    await runOperation(sendSystem, input, w.lea());
    vi.useRealTimers();
    const again = await runOperation(clientSystem, input, w.marie());
    expect(again).toMatchObject({ state: "to_validate", canRequest: true });
    expect(again.changes[0]?.open).toBe(false);
  });

  it("refuses an empty request", async () => {
    const w = await sentWorld();
    await expect(
      runOperation(requestSystemChange, { projectId: PROJECT, text: " \u200b " }, w.marie()),
    ).rejects.toMatchObject({ messageKey: "design.error.changeEmpty" });
  });
});

describe("the client's words of the design system", () => {
  it("says where it stands for her, cleans her text and knows when French elides", () => {
    const system = finProposedSystem();
    expect(clientSystemState({ ...system, state: "accepted" }, false)).toBe("to_validate");
    expect(clientSystemState({ ...system, state: "accepted" }, true)).toBe("change_requested");
    expect(clientSystemState({ ...system, state: "validated" }, true)).toBe("validated");
    expect(cleanChangeText(" a\r\nb\u202e ")).toBe("a\nb");
    expect(elisionOf("Atelier Lumière")).toBe("yes");
    expect(elisionOf("Studio Nord")).toBe("no");
  });
});

/** KO-705: the design system edited by hand, written as its next revision. */
describe("the team edits the design system by hand (KO-705)", () => {
  // The operation's input as a door gives it, from the spec's readonly system.
  const edit = (system: DesignSystem, change: Partial<DesignSystem> = {}) =>
    structuredClone({
      projectId: PROJECT,
      baseRevision: system.revision,
      colors: change.colors ?? system.colors,
      typography: change.typography ?? system.typography,
      components: change.components ?? system.components,
    }) as UpdateSystemInput;
  const prune = (system: DesignSystem, value: string) =>
    system.colors.map((color) => (color.name === "Prune" ? { ...color, value } : color));

  it("writes revision 2 of a validated charte, back to accepted and to send to Marie again", async () => {
    const charte = finCharteSystem(MARIE, LEA, LEA);
    const w = world(charte);
    const out = await runOperation(
      updateSystem,
      edit(charte, { colors: prune(charte, "#5A2D55") }),
      w.lea(),
    );
    expect(out.backToClient).toBe(true);
    expect(out.system).toMatchObject({
      revision: 2,
      state: "accepted",
      accepted: { by: LEA, name: "Léa Martin" },
      sent: null,
      validated: null,
    });
    const saved = w.system();
    expect(saved?.colors.find((color) => color.name === "Prune")?.value).toBe("#5A2D55");
    expect(saved?.sent).toBeUndefined();
    expect(saved?.validated).toBeUndefined();
    expect(w.writes).toHaveLength(1);
    expect(w.writes[0]).toMatchObject({ op: "update", kind: "design.system", baseVersion: 1 });
    expect(updateSystem.log?.({ input: edit(charte), output: out })).toEqual({
      key: "design.log.systemUpdated",
      params: { revision: 2 },
    });
    // The client's page says nothing until the team sends it again.
    expect((await runOperation(clientSystem, input, w.marie())).state).toBeNull();
    // Sending it again is allowed: it was taken back from her.
    await runOperation(sendSystem, input, w.lea());
    expect(w.system()?.sent?.by).toBe(LEA);
  });

  it("keeps a component's look set by hand, and the colours it names join its tokens", async () => {
    const charte = finCharteSystem(MARIE, LEA, LEA);
    const w = world(charte);
    const components = charte.components.map((component) =>
      component.name === "Bouton principal"
        ? { ...component, look: { fill: "Or", radius: 20 } }
        : component,
    );
    const out = await runOperation(updateSystem, edit(charte, { components }), w.lea());
    expect(out.system.components[0]).toMatchObject({ look: { fill: "Or", radius: 20 } });
    expect(out.system.components[1]?.look).toBeNull();
  });

  it("refuses any edit while the Design is frozen for its version (KO-711)", async () => {
    const charte = finCharteSystem(MARIE, LEA, LEA);
    const frozen = {
      number: "0.1.0",
      current: false,
      signed: true,
      deliverables: { design: "frozen" },
    };
    const w = world(charte, [frozen as KitSpecVersion]);
    await expect(
      runOperation(updateSystem, edit(charte, { colors: prune(charte, "#5A2D55") }), w.lea()),
    ).rejects.toMatchObject({ messageKey: "design.error.frozen", params: { version: "0.1.0" } });
    expect(w.writes).toEqual([]);
    // v0.2.0 opened after it: the Design works for it, and the charte changes again.
    const next = world(charte, [
      frozen as KitSpecVersion,
      { number: "0.2.0", current: true, signed: false },
    ]);
    const out = await runOperation(
      updateSystem,
      edit(charte, { colors: prune(charte, "#5A2D55") }),
      next.lea(),
    );
    expect(out.system.revision).toBe(2);
  });

  it("refuses a stale revision, an edit that does not hold, an unchanged one, and the client", async () => {
    const charte = finCharteSystem(MARIE, LEA, LEA);
    const w = world(charte);
    await expect(
      runOperation(updateSystem, { ...edit(charte), baseRevision: 3 }, w.lea()),
    ).rejects.toMatchObject({ messageKey: "design.error.systemChanged" });
    const twice = charte.colors.map((color) => ({ ...color, name: "Prune" }));
    await expect(
      runOperation(updateSystem, edit(charte, { colors: twice }), w.lea()),
    ).rejects.toMatchObject({ messageKey: "design.error.editInvalid" });
    const paid = {
      ...charte.typography,
      titles: { ...charte.typography.titles, font: "Helvetica Neue" },
    };
    await expect(
      runOperation(updateSystem, edit(charte, { typography: paid }), w.lea()),
    ).rejects.toMatchObject({ messageKey: "design.error.editInvalid" });
    await expect(runOperation(updateSystem, edit(charte), w.lea())).rejects.toMatchObject({
      messageKey: "design.error.unchanged",
    });
    await expect(
      runOperation(updateSystem, edit(charte, { colors: prune(charte, "#5A2D55") }), w.marie()),
    ).rejects.toThrow();
    await expect(runOperation(updateSystem, edit(charte), world().lea())).rejects.toMatchObject({
      messageKey: "design.error.noSystem",
    });
    expect(w.writes).toEqual([]);
  });

  it("accepts a proposal it edits, as the team owns what it changes", async () => {
    const proposed = finProposedSystem();
    const w = world(proposed);
    const out = await runOperation(
      updateSystem,
      edit(proposed, { colors: prune(proposed, "#5A2D55") }),
      w.lea(),
    );
    expect(out).toMatchObject({ backToClient: false, system: { revision: 2, state: "accepted" } });
  });
});
