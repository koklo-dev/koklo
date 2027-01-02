import type { Database } from "@koklo/db";
import { example, exampleMessages } from "@koklo/example";
import {
  createTranslator,
  defineDeliverable,
  defineModule,
  defineOperation,
  defineProposal,
  isHumanOnly,
  isProposalOperation,
  kitMessages,
  trusted,
  type ValidatedModules,
  z,
} from "@koklo/kit";
import { os } from "@orpc/server";
import { describe, expect, it } from "vitest";
import { type AppOptions, createApp, operationDoorsOf } from "../src/app.ts";
import type { ApiDeps } from "../src/deps.ts";
import { isNestedAgentOperation } from "../src/koklo-agent/operations.ts";
import { mcpToolsOf } from "../src/mcp/server.ts";
import { loadModules } from "../src/modules.ts";
import type { OperationSession } from "../src/operations/invoke.ts";
import {
  type DoorInventory,
  HTTP_ROUTES_OUTSIDE_OPERATIONS,
  httpRoutesOf,
  LEGACY_RPC_ROUTES,
  parityProblems,
  rpcRoutesOf,
} from "../src/operations/parity.ts";

/**
 * Parity of the three doors (ADR 0005, KO-005), on the app's real wiring. Building the app touches no database, so
 * this runs in CI without Postgres.
 */

const deps = {
  db: {} as Database,
  hub: { subscribe: () => () => undefined },
  actorOf: async () => undefined,
  gitMode: "local",
  cipher: null,
  github: undefined,
  webhookSecret: undefined,
  requestSync: async () => true,
} as unknown as ApiDeps;

function optionsWith(modules?: ValidatedModules): AppOptions {
  return {
    authHandler: async () => new Response(null, { status: 204 }),
    authSecret: "unused",
    publicUrl: "http://koklo.test",
    loginMethods: { github: false, magicLink: true },
    devSignIn: async () => undefined,
    ...(modules ? { modules, messages: [exampleMessages] } : {}),
  };
}

const anyone = { userId: "parity", organizationId: "parity", request: null };

/** What each door of an app built with these options serves. */
function inventoryOf(options: AppOptions): DoorInventory {
  const doors = operationDoorsOf(deps, options);
  return {
    operations: doors.registry.operations.map((entry) => entry.operation.id),
    rpcRoutes: rpcRoutesOf(doors.router),
    mcpTools: mcpToolsOf(doors.registry).map((tool) => tool.name),
    agentTools: Object.keys(doors.agentTools(anyone)),
    agentExcluded: doors.registry.operations
      .filter(
        (entry) => isProposalOperation(entry.operation) || isNestedAgentOperation(entry.operation),
      )
      .map((entry) => entry.operation.id),
    humanOnly: doors.registry.operations
      .filter((entry) => isHumanOnly(entry.operation))
      .map((entry) => entry.operation.id),
    httpRoutes: httpRoutesOf(createApp(deps, options)),
  };
}

/** The example module's operations and the platform's own, each on the three doors. */
const COVERED = [
  "example.hello",
  "example.wave",
  "example.seal",
  "agents.createToken",
  "notifications.list",
  "notifications.markRead",
  "notifications.markAllRead",
  "search.query",
  "account.setPreferences",
  "organization.setDefaults",
  "team.setActiveOrganization",
  "team.createOrganization",
  "team.checkSlug",
  "team.summary",
  "team.members",
  "team.roles",
  "team.changeRole",
  "team.removeMember",
  // Inviting people and Koklo preparing the invitations (KO-302).
  "team.invite",
  "team.resendInvitation",
  "team.cancelInvitation",
  "team.proposeInvitations",
  "agent.monthlyUsage",
  // The person's conversations with Koklo (KO-206).
  "koklo.listConversations",
  "koklo.listMessages",
  "koklo.openTurn",
  "koklo.ask",
  // Ported from the hand-written routes (KO-019).
  "me.get",
  "projects.list",
  "projects.create",
  // Opening a project and changing its name and sentence (KO-107).
  "projects.get",
  "projects.update",
  // A project's creation, its content language and its people (KO-106).
  "projects.creationStatus",
  "projects.retryCreation",
  "projects.setContentLanguage",
  "projects.people",
  // Inviting a client to a project (KO-304).
  "project-info.inviteClient",
  "project-info.cancelClientInvitation",
  "project-info.removeClient",
  "sync.status",
  "sync.retry",
  "conflicts.list",
  "conflicts.resolve",
  // What a client's desktop is made of (KO-306).
  "desktop.get",
  "functional.listEntities",
  "functional.createEntity",
  "functional.updateEntity",
  "functional.deleteEntity",
  "settings.listAiKeys",
  "settings.verifyAiKey",
  "settings.setAiKey",
  "settings.removeAiKey",
  "settings.getGithub",
  "settings.startGithubInstall",
  "settings.listGithubRepos",
];

describe("parity of the operations, oRPC routes, MCP tools and agent tools (KO-005)", () => {
  it.each([
    ["the installed modules", undefined],
    ["the example module", loadModules([example])],
  ])("serves the same set on every door with %s", (_, modules) => {
    const inventory = inventoryOf(optionsWith(modules));
    expect(parityProblems(inventory)).toEqual([]);
    const tools = inventory.operations.map((id) => id.replaceAll(".", "_"));
    // A human-only operation is no MCP tool (KO-911): no agent runs it.
    const human = (inventory.humanOnly ?? []).map((id) => id.replaceAll(".", "_"));
    expect([...inventory.mcpTools].sort()).toEqual(
      tools.filter((tool) => !human.includes(tool)).sort(),
    );
    // A module's proposal runs a model, so the Koklo agent has no tool for it (KO-208).
    const agentOnly = tools.filter(
      (tool) => !(inventory.agentExcluded ?? []).includes(tool.replace("_", ".")),
    );
    expect([...inventory.agentTools].sort()).toEqual([...agentOnly].sort());
  });

  it("serves every operation a deliverable generates on the three doors (KO-1302)", () => {
    const engine = defineDeliverable({
      module: "ledger",
      deliverable: "data",
      sections: [
        { id: "accounts", kind: "list", title: "ledger.accounts", item: "ledger.account" },
      ],
      items: [{ kind: "ledger.account", unit: "table" }],
    });
    const ledger = defineModule({
      id: "ledger",
      name: "Ledger",
      color: "#c2410c",
      spaces: ["product"],
      permissions: engine.permissions,
      operations: engine.operations,
      entities: engine.entities,
      review: engine.review,
      versionChanges: engine.versionChanges,
      framing: engine.framing,
    });
    const inventory = inventoryOf(optionsWith(loadModules([example, ledger])));
    expect(parityProblems(inventory)).toEqual([]);
    const generated = engine.operations.map((op) => op.id);
    expect(generated).toHaveLength(19);
    for (const id of generated) {
      const tool = id.replaceAll(".", "_");
      expect(inventory.mcpTools).toContain(tool);
      expect(inventory.agentTools).toContain(tool);
      expect(inventory.rpcRoutes).toContain(`/rpc/${id.replace(".", "/")}`);
    }
  });

  it("serves the versions operations on every door when framing is on (KO-401)", () => {
    const inventory = inventoryOf({ ...optionsWith(), previewModules: ["framing"] });
    expect(parityProblems(inventory)).toEqual([]);
    for (const tool of ["versions_list", "versions_create"]) {
      expect(inventory.mcpTools).toContain(tool);
      expect(inventory.agentTools).toContain(tool);
    }
    expect(inventory.rpcRoutes).toContain("/rpc/versions/create");
    // The framing module's operation, implemented by the platform (KO-402).
    expect(inventory.mcpTools).toContain("framing_overview");
    expect(inventory.agentTools).toContain("framing_overview");
    expect(inventory.rpcRoutes).toContain("/rpc/framing/overview");
    expect(inventoryOf(optionsWith()).operations).not.toContain("framing.overview");
  });

  it("serves Koklo's proposal of the Functional spec on the screen and MCP, not to the Koklo agent (KO-405)", () => {
    const inventory = inventoryOf({ ...optionsWith(), previewModules: ["framing", "functional"] });
    expect(parityProblems(inventory)).toEqual([]);
    expect(inventory.agentExcluded).toContain("functional.propose");
    expect(inventory.rpcRoutes).toContain("/rpc/functional/propose");
    expect(inventory.mcpTools).toContain("functional_propose");
    expect(inventory.agentTools).not.toContain("functional_propose");
    // KO-1007: a change request found during the acceptance, planned in the next version, on every door.
    for (const tool of ["stopProposal", "acceptProposed", "dismissProposed", "planRequest"]) {
      expect(inventory.mcpTools).toContain(`functional_${tool}`);
      expect(inventory.agentTools).toContain(`functional_${tool}`);
    }
    const off = inventoryOf(optionsWith()).operations.filter((id) => id.startsWith("functional."));
    expect(off).not.toContain("functional.propose");
    expect(off).not.toContain("functional.acceptProposed");
  });

  it("serves the Review on every door only when it is on, and functional.reviewSummary with Functional (KO-501)", () => {
    const inventory = inventoryOf({
      ...optionsWith(),
      previewModules: ["framing", "functional", "review"],
    });
    expect(parityProblems(inventory)).toEqual([]);
    for (const tool of ["review_overview", "functional_reviewSummary"]) {
      expect(inventory.mcpTools).toContain(tool);
      expect(inventory.agentTools).toContain(tool);
    }
    expect(inventory.rpcRoutes).toContain("/rpc/review/overview");
    const without = inventoryOf({ ...optionsWith(), previewModules: ["framing", "functional"] });
    expect(without.operations.filter((id) => id.startsWith("review."))).toEqual([]);
    expect(without.mcpTools.filter((tool) => tool.startsWith("review_"))).toEqual([]);
  });

  it("serves the Versions module's operations on every door only when it is on (KO-506, KO-602, KO-603, KO-607, KO-608)", () => {
    const inventory = inventoryOf({
      ...optionsWith(),
      previewModules: ["framing", "functional", "review", "versions"],
    });
    expect(parityProblems(inventory)).toEqual([]);
    for (const tool of [
      "versions_list",
      "versions_create",
      "versions_get",
      "versions_elements",
      "versions_diff",
      "versions_follow",
      "versions_update",
      "versions_delete",
      "versions_submit",
      "versions_remind",
    ]) {
      expect(inventory.mcpTools).toContain(tool);
      expect(inventory.agentTools).toContain(tool);
    }
    expect(inventory.rpcRoutes).toContain("/rpc/versions/submit");
    expect(inventory.rpcRoutes).toContain("/rpc/versions/follow");
    expect(inventory.rpcRoutes).toContain("/rpc/versions/diff");
    for (const tool of [
      "functional_diff",
      "functional_requested",
      "functional_clientChanges",
      "functional_validateChange",
    ]) {
      expect(inventory.mcpTools).toContain(tool);
      expect(inventory.agentTools).toContain(tool);
    }
    const without = inventoryOf({ ...optionsWith(), previewModules: ["framing"] });
    expect(without.operations.filter((id) => id.startsWith("versions."))).toEqual([
      "versions.list",
      "versions.create",
    ]);
  });

  it("serves the Design module's operations on every door only when it is on (KO-701)", () => {
    const inventory = inventoryOf({
      ...optionsWith(),
      previewModules: ["framing", "functional", "review", "versions", "design"],
    });
    expect(parityProblems(inventory)).toEqual([]);
    for (const tool of [
      "design_overview",
      "design_system",
      "design_supports",
      "design_screens",
      "design_journeys",
      "design_setLogo",
      // KO-702: Koklo's proposal is an action of its own, so Koklo's door has it too (it passes its own system there).
      "design_proposeSystem",
      "design_dismissSystem",
      // KO-703: the team accepts and sends the design system, the client reads, validates or asks for a change.
      "design_acceptSystem",
      "design_sendSystem",
      "design_clientSystem",
      "design_validateSystem",
      "design_requestSystemChange",
      // KO-705: the team edits the design system by hand in the inspector.
      "design_updateSystem",
      // KO-706: the team sets the supports the screens are drawn and validated on.
      "design_setSupports",
      // KO-707: Koklo proposes the list of screens (an action of its own, like the system); the team trims and validates it.
      "design_screenList",
      "design_proposeScreens",
      "design_addScreen",
      "design_dismissScreen",
      "design_restoreScreen",
      "design_validateScreenList",
      // KO-708, KO-709: the team changes a screen's sheet; the sheet itself, which `koklo design pull` writes locally.
      "design_updateScreen",
      "design_brief",
      // KO-710: the client reads her screens by journey in her "Votre projet".
      "design_clientScreens",
      // KO-802: a new revision of a screen's mockup sends the screen back to review.
      "design_markScreenDrawn",
      // KO-806: the Mockups app sends a reviewed screen to the client; the Design sets its state.
      "design_markScreenSent",
    ]) {
      expect(inventory.mcpTools).toContain(tool);
      expect(inventory.agentTools).toContain(tool);
    }
    expect(inventory.rpcRoutes).toContain("/rpc/design/overview");
    expect(inventory.rpcRoutes).toContain("/rpc/design/validateSystem");
    expect(inventory.rpcRoutes).toContain("/rpc/design/updateSystem");
    expect(inventory.rpcRoutes).toContain("/rpc/design/setSupports");
    expect(inventory.rpcRoutes).toContain("/rpc/design/proposeScreens");
    expect(inventory.rpcRoutes).toContain("/rpc/design/validateScreenList");
    expect(inventory.rpcRoutes).toContain("/rpc/design/brief");
    expect(inventory.rpcRoutes).toContain("/rpc/design/clientScreens");
    const without = inventoryOf({ ...optionsWith(), previewModules: ["framing"] });
    expect(without.operations.filter((id) => id.startsWith("design."))).toEqual([]);
    expect(without.mcpTools.filter((tool) => tool.startsWith("design_"))).toEqual([]);
  });

  it("serves the Mockups module's operations on every door only when it is on (KO-801 to KO-807)", () => {
    const inventory = inventoryOf({
      ...optionsWith(),
      previewModules: ["framing", "functional", "review", "versions", "design", "mockups"],
    });
    expect(parityProblems(inventory)).toEqual([]);
    for (const tool of [
      "mockups_screens",
      "mockups_mockup",
      "mockups_check",
      "mockups_startDrawing",
      "mockups_abandonDrawing",
      "mockups_reportDrawing",
      "mockups_drawings",
      "mockups_push",
      "mockups_instructions",
      // KO-805: Koklo draws a screen, an action of its own like the Design's proposals; Koklo's door passes its drawing.
      "mockups_draw",
      // KO-806: the team sends a reviewed screen to the client (irreversible: it tells her).
      "mockups_sendToClient",
      // KO-807: a retouch by hand, or asked of a local agent or Koklo (Koklo's door passes its drawing).
      "mockups_retouch",
      "mockups_askRetouch",
    ]) {
      expect(inventory.mcpTools).toContain(tool);
      expect(inventory.agentTools).toContain(tool);
    }
    expect(inventory.rpcRoutes).toContain("/rpc/mockups/mockup");
    expect(inventory.rpcRoutes).toContain("/rpc/mockups/draw");
    const without = inventoryOf({ ...optionsWith(), previewModules: ["framing", "design"] });
    expect(without.operations.filter((id) => id.startsWith("mockups."))).toEqual([]);
  });

  it("serves the Tickets module's overview on every door only when it is on (KO-901)", () => {
    const inventory = inventoryOf({
      ...optionsWith(),
      previewModules: ["framing", "versions", "design", "tickets"],
    });
    expect(parityProblems(inventory)).toEqual([]);
    expect(inventory.mcpTools).toContain("tickets_overview");
    expect(inventory.agentTools).toContain("tickets_overview");
    expect(inventory.rpcRoutes).toContain("/rpc/tickets/overview");
    // A sprint's board (KO-904): read it, move, give, flag and clear a ticket on every door.
    for (const tool of [
      "tickets_sprint",
      "tickets_move",
      "tickets_assign",
      "tickets_block",
      "tickets_unblock",
      // An agent takes a ticket and reports its session (KO-906).
      "tickets_mine",
      "tickets_take",
      "tickets_report",
      "tickets_endSession",
      "tickets_session",
      // Its pull request and its checks (KO-907); no tool merges one.
      "tickets_pullRequest",
      "tickets_linkPullRequest",
      "tickets_reportTests",
      // The built screen against the validated one, and the fix asked of the agent (KO-908).
      "tickets_pushScreen",
      "tickets_screenCheck",
      "tickets_requestFix",
    ]) {
      expect(inventory.mcpTools).toContain(tool);
      expect(inventory.agentTools).toContain(tool);
    }
    expect(inventory.operations.filter((id) => /^tickets\..*merge/i.test(id))).toEqual([]);
    const without = inventoryOf({
      ...optionsWith(),
      previewModules: ["framing", "versions", "design"],
    });
    expect(without.operations.filter((id) => id.startsWith("tickets."))).toEqual([]);
  });

  it("serves the Acceptance module's operations on every door only when it is on (KO-1001, KO-1002)", () => {
    const inventory = inventoryOf({
      ...optionsWith(),
      previewModules: ["framing", "versions", "design", "tickets", "acceptance"],
    });
    expect(parityProblems(inventory)).toEqual([]);
    expect(inventory.mcpTools).toContain("acceptance_overview");
    expect(inventory.agentTools).toContain("acceptance_overview");
    expect(inventory.rpcRoutes).toContain("/rpc/acceptance/overview");
    // KO-1002: the campaign's proposal, its trials and its opening; versions.markAcceptance moves the version. The
    // opening is irreversible (it tells the client): over MCP it waits for its person's confirmation (ADR 0005).
    for (const tool of [
      "acceptance_proposeCampaign",
      "acceptance_proposal",
      "acceptance_open",
      "acceptance_addTrial",
      "acceptance_editTrial",
      "acceptance_removeTrial",
      "acceptance_reportRun",
      "acceptance_recordResult",
      "acceptance_group",
      "acceptance_feature",
      "acceptance_search",
      "versions_markAcceptance",
    ]) {
      expect(inventory.mcpTools).toContain(tool);
      expect(inventory.agentTools).toContain(tool);
    }
    expect(inventory.rpcRoutes).toContain("/rpc/acceptance/open");
    expect(inventory.humanOnly ?? []).not.toContain("acceptance.open");
    // KO-1005: the client reads her trials on every door; "Ça marche" is her own answer, so no agent gives it.
    expect(inventory.mcpTools).toContain("acceptance_trials");
    expect(inventory.agentTools).toContain("acceptance_trials");
    expect(inventory.rpcRoutes).toContain("/rpc/acceptance/markWorks");
    expect(inventory.humanOnly ?? []).toContain("acceptance.markWorks");
    expect(inventory.mcpTools).not.toContain("acceptance_markWorks");
    // KO-1006: the team reads her trial on every door; "Ça ne marche pas" is her own answer too.
    expect(inventory.mcpTools).toContain("acceptance_trial");
    expect(inventory.agentTools).toContain("acceptance_trial");
    expect(inventory.rpcRoutes).toContain("/rpc/acceptance/sendReturn");
    expect(inventory.humanOnly ?? []).toContain("acceptance.sendReturn");
    expect(inventory.mcpTools).not.toContain("acceptance_sendReturn");
    // KO-1007: the returns, adding one, Koklo's proposal and the classification, with the two operations it calls.
    for (const tool of [
      "acceptance_returns",
      "acceptance_return",
      "acceptance_addReturn",
      "acceptance_proposeClass",
      "acceptance_classify",
      "tickets_createDefect",
      "tickets_defects",
    ]) {
      expect(inventory.mcpTools).toContain(tool);
      expect(inventory.agentTools).toContain(tool);
    }
    expect(inventory.rpcRoutes).toContain("/rpc/acceptance/classify");
    // KO-1008: the release notes, written by Koklo or edited by hand; the client reads hers.
    for (const tool of [
      "acceptance_writeNotes",
      "acceptance_editNotes",
      "acceptance_notes",
      "acceptance_clientNotes",
    ]) {
      expect(inventory.mcpTools).toContain(tool);
      expect(inventory.agentTools).toContain(tool);
    }
    expect(inventory.rpcRoutes).toContain("/rpc/acceptance/editNotes");
    // KO-1009: the report, sending it to the client (irreversible: over MCP it waits for its person) and withdrawing it.
    for (const tool of [
      "acceptance_report",
      "acceptance_sendReport",
      "acceptance_withdrawReport",
    ]) {
      expect(inventory.mcpTools).toContain(tool);
      expect(inventory.agentTools).toContain(tool);
    }
    expect(inventory.rpcRoutes).toContain("/rpc/acceptance/sendReport");
    // KO-1012: what her desktop and her Avancement read of her campaign, on every door.
    expect(inventory.mcpTools).toContain("acceptance_clientWindow");
    expect(inventory.agentTools).toContain("acceptance_clientWindow");
    expect(inventory.rpcRoutes).toContain("/rpc/acceptance/clientWindow");
    const without = inventoryOf({
      ...optionsWith(),
      previewModules: ["framing", "versions", "design", "tickets"],
    });
    expect(without.operations.filter((id) => id.startsWith("acceptance."))).toEqual([]);
  });

  it("serves the Delivery module's operations on every door only when it is on (KO-1101 to KO-1107)", () => {
    const inventory = inventoryOf({
      ...optionsWith(),
      previewModules: ["framing", "versions", "design", "tickets", "acceptance", "delivery"],
    });
    expect(parityProblems(inventory)).toEqual([]);
    // Koklo reads GitHub and never deploys: reading, telling a deployment another CI ran, a failure's ticket; her site.
    for (const tool of [
      "delivery_overview",
      "delivery_goLive",
      "delivery_history",
      "delivery_report",
      "delivery_failureTicket",
      "delivery_clientSite",
      "acceptance_signed",
    ]) {
      expect(inventory.mcpTools).toContain(tool);
      expect(inventory.agentTools).toContain(tool);
    }
    expect(inventory.rpcRoutes).toContain("/rpc/delivery/report");
    expect(
      inventory.operations.filter((id) => /^delivery\..*(deploy|merge|tag)/i.test(id)),
    ).toEqual([]);
    const without = inventoryOf({
      ...optionsWith(),
      previewModules: ["framing", "versions", "design", "tickets", "acceptance"],
    });
    expect(without.operations.filter((id) => id.startsWith("delivery."))).toEqual([]);
  });

  it("refuses the client's own answers on the trials and her signature to any agent token, hers included (KO-1005, KO-1006, KO-1010)", async () => {
    const options = {
      ...optionsWith(),
      previewModules: ["framing", "versions", "design", "tickets", "acceptance"],
    } satisfies AppOptions;
    const { invoker } = operationDoorsOf(deps, options);
    const hers: OperationSession = {
      actor: { kind: "agent", userId: "marie", agentId: "token-of-marie" },
      organizationId: "lune",
      locale: "fr",
      timeZone: "Europe/Paris",
    };
    const keyOf = (error: unknown) => (error as { messageKey?: string }).messageKey;
    const human = (inventoryOf(options).humanOnly ?? []).filter((id) =>
      id.startsWith("acceptance."),
    );
    expect(human).toEqual(["acceptance.markWorks", "acceptance.sendReturn", "acceptance.sign"]);
    const inventory = inventoryOf(options);
    expect(inventory.mcpTools).not.toContain("acceptance_sign");
    expect(inventory.mcpTools).not.toContain("versions_markAccepted");
    expect(inventory.mcpTools).toContain("acceptance_clientReport");
    for (const id of human) {
      for (const door of ["mcp", "screen", "agent"] as const) {
        const refused = await invoker.invoke(door, id, {}, hers).catch(keyOf);
        expect(refused, `${id} on ${door}`).toBe("kit.error.humanOnly");
      }
    }
  });

  it("covers the example module's operations and the platform's own (agent tokens, the bell, search ⌘K)", () => {
    const inventory = inventoryOf(optionsWith(loadModules([example])));
    expect(inventory.operations).toEqual(expect.arrayContaining(COVERED));
    for (const id of COVERED) {
      const tool = id.replaceAll(".", "_");
      expect(inventory.rpcRoutes, id).toContain(`/rpc/${id.replace(".", "/")}`);
      if ((inventory.humanOnly ?? []).includes(id))
        expect(inventory.mcpTools, id).not.toContain(tool);
      else expect(inventory.mcpTools, id).toContain(tool);
      // Koklo's own door has no tool for what starts a model run (KO-206, and a proposal, KO-208).
      if (isNestedAgentOperation({ id }) || (inventory.agentExcluded ?? []).includes(id)) {
        expect(inventory.agentTools, id).not.toContain(tool);
      } else expect(inventory.agentTools, id).toContain(tool);
    }
  });

  it("serves a module's propose on the screen and MCP, and on purpose not to the Koklo agent (KO-208)", () => {
    const notes = defineModule({
      id: "notes",
      name: "Notes",
      color: "#f59e0b",
      spaces: ["product"],
      permissions: ["notes.write"],
      operations: [
        defineOperation({
          id: "notes.add",
          summary: "Adds a note.",
          permission: "notes.write",
          input: z.object({ projectId: z.uuid(), text: z.string() }),
          output: z.object({}),
          effect: "write",
          log: () => ({ key: "notes.activity.added" }),
          run: async () => ({}),
        }),
        defineProposal({
          id: "notes",
          permission: "notes.write",
          target: "notes.add",
          instructions: trusted`Propose notes.`,
          output: ({ title }) => ({ text: title }),
        }),
      ],
    });
    const inventory = inventoryOf(optionsWith(loadModules([notes])));
    expect(inventory.agentExcluded).toEqual([
      "notes.propose",
      "koklo.openTurn",
      "koklo.ask",
      "team.proposeInvitations",
    ]);
    expect(inventory.rpcRoutes).toContain("/rpc/notes/propose");
    expect(inventory.mcpTools).toContain("notes_propose");
    expect(inventory.agentTools).not.toContain("notes_propose");
    expect(inventory.agentTools).toContain("notes_add");
    expect(parityProblems(inventory)).toEqual([]);
    // A tool for it on the agent door breaks parity.
    expect(
      parityProblems({ ...inventory, agentTools: [...inventory.agentTools, "notes_propose"] }),
    ).toEqual([
      "Operation notes.propose is excluded from the agent but has the tool notes_propose.",
    ]);
  });

  it("keeps merge, sign, freeze and the person's answers human-only: refused to any agent token, not on MCP (KO-911)", async () => {
    const options = {
      ...optionsWith(),
      previewModules: ["framing", "versions", "design", "tickets", "agents"],
    } satisfies AppOptions;
    const inventory = inventoryOf(options);
    expect([...(inventory.humanOnly ?? [])].sort()).toEqual([
      "agents.approveConfirmation",
      "agents.authorize",
      "agents.createToken",
      "agents.denyConfirmation",
      "agents.refuse",
      "framing.freeze",
      "framing.reopen",
      "versions.approve",
      // The client's acceptance, set by her signature (KO-1010).
      "versions.markAccepted",
    ]);
    // No operation merges a pull request, and none returns a secret's value yet.
    expect(inventory.operations.filter((id) => /merge/i.test(id))).toEqual([]);
    expect(parityProblems(inventory)).toEqual([]);
    expect(
      parityProblems({ ...inventory, mcpTools: [...inventory.mcpTools, "framing_freeze"] }),
    ).toEqual(["Operation framing.freeze is human-only but has the MCP tool framing_freeze."]);
    // Koklo's own door keeps them: an irreversible one waits for the person's card there (ADR 0005).
    expect(inventory.agentTools).toContain("versions_approve");

    const { invoker } = operationDoorsOf(deps, options);
    const session = (actor: OperationSession["actor"]): OperationSession => ({
      actor,
      organizationId: "lune",
      locale: "fr",
      timeZone: "Europe/Paris",
    });
    const owner = session({ kind: "person", userId: "awa" });
    const ownersAgent = session({ kind: "agent", userId: "awa", agentId: "token-of-awa" });
    const keyOf = (error: unknown) => (error as { messageKey?: string }).messageKey;
    for (const id of inventory.humanOnly ?? []) {
      // Refused before anything else is read, whatever the role of the agent's person, on every door.
      for (const door of ["mcp", "screen", "agent"] as const) {
        const refused = await invoker.invoke(door, id, {}, ownersAgent).catch(keyOf);
        expect(refused, `${id} on ${door}`).toBe("kit.error.humanOnly");
      }
      // Her person goes past that rule: whatever stops her next is another check (here, the empty input).
      const allowed = await invoker.invoke("screen", id, {}, owner).catch(keyOf);
      expect(allowed, id).not.toBe("kit.error.humanOnly");
    }
    const message = createTranslator([kitMessages]).forLocale("fr")("kit.error.humanOnly");
    expect(message).toBe(
      "Seule une personne peut faire cela, dans Koklo ou sur GitHub. Aucun agent ne le fait.",
    );
  });

  it("fails and names a route added by hand in apps/api without an operation", () => {
    const options = optionsWith(loadModules([example]));
    const app = createApp(deps, options);
    app.post("/api/tickets/move", (c) => c.json({ moved: true }));
    const inventory = { ...inventoryOf(options), httpRoutes: httpRoutesOf(app) };

    expect(parityProblems(inventory)).toEqual([
      "Route POST /api/tickets/move is written by hand in apps/api without an operation.",
    ]);
  });

  it("fails and names an oRPC procedure added by hand next to the operations' routes", () => {
    const options = optionsWith(loadModules([example]));
    const handWritten = {
      ...operationDoorsOf(deps, options).router,
      tickets: { move: os.handler(() => ({ moved: true })) },
    };
    const inventory = { ...inventoryOf(options), rpcRoutes: rpcRoutesOf(handWritten) };
    const problems = parityProblems(inventory);

    expect(problems).toContain(
      "Route /rpc/tickets/move is written by hand in apps/api without an operation.",
    );
  });

  it("names what a door is missing, and a tool that is not an operation", () => {
    const inventory = inventoryOf(optionsWith(loadModules([example])));
    const problems = parityProblems({
      ...inventory,
      rpcRoutes: inventory.rpcRoutes.filter((route) => route !== "/rpc/example/wave"),
      mcpTools: inventory.mcpTools.filter((tool) => tool !== "example_seal"),
      agentTools: [...inventory.agentTools.filter((tool) => tool !== "example_hello"), "shell_run"],
    });

    expect(problems).toEqual([
      "Operation example.hello has no Koklo agent tool example_hello.",
      "Operation example.wave has no oRPC route /rpc/example/wave.",
      "Operation example.seal has no MCP tool example_seal.",
      "Koklo agent tool shell_run is not an operation.",
    ]);
  });

  it("names a legacy route that is no longer served or has become an operation (KO-019)", () => {
    const inventory = inventoryOf(optionsWith());
    const httpRoutes = Object.keys(HTTP_ROUTES_OUTSIDE_OPERATIONS);

    expect(
      parityProblems(inventory, { legacyRpcRoutes: ["/rpc/llm/list", "/rpc/me/get"], httpRoutes }),
    ).toEqual([
      "Legacy route /rpc/llm/list is no longer served: remove it from LEGACY_RPC_ROUTES.",
      "Legacy route /rpc/me/get is now an operation: remove it from LEGACY_RPC_ROUTES.",
    ]);
  });

  it("serves no hand-written route any more, and explains each HTTP exception (KO-019)", () => {
    expect(LEGACY_RPC_ROUTES).toEqual([]);
    for (const reason of Object.values(HTTP_ROUTES_OUTSIDE_OPERATIONS)) {
      expect(reason.length).toBeGreaterThan(10);
    }
  });
});
