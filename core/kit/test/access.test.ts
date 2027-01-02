import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  type AccessPath,
  CORE_PERMISSIONS,
  clientSpace,
  createAccessPolicy,
  defineSpaceTemplate,
  KitManifestError,
  manifestIssues,
  ORGANIZATION_ROLES,
  permissionMatches,
  productSpace,
  type RoleRef,
  SHIPPED_SPACE_TEMPLATES,
  spaceTemplateIssues,
} from "../src/index.ts";
import { moduleOf } from "./helpers.ts";

const tickets = moduleOf("tickets", {
  permissions: ["tickets.read", "tickets.write", "tickets.move"],
});
const idea = moduleOf("idea", {
  permissions: ["idea.read", "idea.write", "idea.comment", "idea.publish"],
  clientOnly: ["idea.comment"],
});
const versions = moduleOf("versions", {
  permissions: ["versions.read", "versions.validate", "versions.sign"],
});
const policy = createAccessPolicy({ modules: [tickets, idea, versions] });

const developer: RoleRef = { scope: "space", template: "product", role: "developer" };
const designer: RoleRef = { scope: "space", template: "product", role: "designer" };
const client: RoleRef = { scope: "space", template: "client", role: "client" };
const viewer: RoleRef = { scope: "space", template: "client", role: "viewer" };
const owner: RoleRef = { scope: "organization", role: "owner" };
const admin: RoleRef = { scope: "organization", role: "admin" };

const path = (role: RoleRef, modules: readonly string[] | null): AccessPath => ({
  role,
  enabledModules: modules === null ? null : new Set(modules),
});

const catalog = (locale: string): Record<string, string> =>
  JSON.parse(readFileSync(resolve(import.meta.dirname, `../src/messages/${locale}.json`), "utf8"));

describe("roles of the shipped templates (ADR 0006)", () => {
  it("lists tickets.write among the Developer role's permissions when a module declares it", () => {
    expect(policy.rolePermissions(developer)).toContain("tickets.write");
    expect(policy.rolePermissions(designer)).toContain("tickets.write");
  });

  it("lets the Developer publish the idea and not the Designer (KO-203)", () => {
    expect(policy.rolePermissions(developer)).toContain("idea.publish");
    expect(policy.rolePermissions(designer)).toContain("idea.write");
    expect(policy.rolePermissions(designer)).not.toContain("idea.publish");
    expect(policy.rolePermissions(client)).not.toContain("idea.publish");
  });

  it("keeps the organization's own permissions for Owner and Admin", () => {
    expect(policy.rolePermissions(developer)).not.toContain("organization.manage");
    expect(policy.rolePermissions(developer)).not.toContain("project.manage");
    // Everything but the client's own words (KO-307).
    expect(policy.rolePermissions(owner)).toEqual(
      policy.permissions.filter((permission) => permission !== "idea.comment"),
    );
    expect(policy.rolePermissions(admin)).toContain("organization.manage");
    expect(policy.rolePermissions(admin)).not.toContain("organization.delete");
  });

  it("gives idea.comment to the Client and to nobody of the agency, the Viewer included (KO-307)", () => {
    expect(policy.rolePermissions(client)).toContain("idea.comment");
    for (const role of [viewer, owner, admin, developer, designer]) {
      expect(policy.rolePermissions(role)).not.toContain("idea.comment");
    }
  });

  it("lets the Client read, comment and validate, and the Viewer only read", () => {
    // Tickets are how the agency builds (sprint 9): the client side never reads them, whatever `*.read` says.
    expect(policy.rolePermissions(client)).toEqual([
      "team.read",
      "space.read",
      "project.read",
      "idea.read",
      "idea.comment",
      "versions.validate",
    ]);
    expect(policy.rolePermissions(viewer)).toEqual([
      "team.read",
      "space.read",
      "project.read",
      "idea.read",
    ]);
  });

  it("gives the agency's roles the versions, and their creation to Owner and Admin only (KO-401)", () => {
    for (const role of [developer, designer]) {
      expect(policy.rolePermissions(role)).not.toContain("versions.manage");
    }
    expect(policy.rolePermissions(developer)).toContain("versions.read");
    expect(policy.rolePermissions(designer)).toContain("versions.read");
  });

  it("keeps who-is-in-the-organization (team.members) to the agency's roles, not the client side (KO-105)", () => {
    for (const role of [owner, admin, developer, designer]) {
      expect(policy.rolePermissions(role)).toContain("team.members");
    }
    expect(policy.rolePermissions(client)).not.toContain("team.members");
    expect(policy.rolePermissions(viewer)).not.toContain("team.members");
  });

  it("gives nothing for an unknown role and knows the template of each role", () => {
    expect(
      policy.rolePermissions({ scope: "space", template: "client", role: "developer" }),
    ).toEqual([]);
    expect(policy.role(owner)?.name).toBe("kit.role.owner");
    expect(policy.template("product")).toBe(productSpace);
    expect(policy.template("finance")).toBeUndefined();
    expect(policy.organizationRoles).toBe(ORGANIZATION_ROLES);
    expect(policy.templates).toBe(SHIPPED_SPACE_TEMPLATES);
  });

  it("names every template and role in the French and English catalogs", () => {
    const keys = [
      ...SHIPPED_SPACE_TEMPLATES.flatMap((template) => [
        template.name,
        ...template.roles.map((role) => role.name),
      ]),
      ...ORGANIZATION_ROLES.map((role) => role.name),
    ];
    for (const locale of ["fr", "en"]) {
      for (const key of keys) expect(catalog(locale)[key], `${locale} ${key}`).toBeTruthy();
    }
    expect(catalog("fr")["kit.role.viewer"]).toBe("Suivi");
  });
});

describe("allows", () => {
  it("is the union of the roles on the paths", () => {
    const paths = [path(viewer, ["idea"]), path(client, ["idea"])];
    expect(policy.allows("idea.comment", paths)).toBe(true);
    expect(policy.allows("idea.comment", [path(viewer, ["idea"])])).toBe(false);
    expect(policy.allows("idea.write", paths)).toBe(false);
  });

  it("refuses a module disabled where the role applies, even to the Owner", () => {
    expect(policy.allows("tickets.move", [path(owner, ["idea"])])).toBe(false);
    expect(policy.allows("tickets.move", [path(owner, ["tickets"])])).toBe(true);
    expect(policy.allows("tickets.move", [path(owner, null)])).toBe(true);
  });

  it("never limits the core's permissions by modules, and refuses unknown permissions", () => {
    expect(policy.allows("project.read", [path(viewer, [])])).toBe(true);
    expect(policy.allows("crm.read", [path(owner, null)])).toBe(false);
    expect(policy.moduleOf("tickets.move")).toBe("tickets");
    expect(policy.moduleOf("project.read")).toBeUndefined();
  });
});

describe("space templates", () => {
  it("matches permission patterns", () => {
    expect(permissionMatches("*", "tickets.write")).toBe(true);
    expect(permissionMatches("*.read", "tickets.read")).toBe(true);
    expect(permissionMatches("*.read", "tickets.readAll")).toBe(false);
    expect(permissionMatches("tickets.*", "tickets.move")).toBe(true);
    expect(permissionMatches("tickets.*", "idea.move")).toBe(false);
    expect(permissionMatches("versions.sign", "versions.sign")).toBe(true);
  });

  it("reports malformed templates and refuses to build a policy from them", () => {
    const broken = defineSpaceTemplate({
      id: "Sales",
      name: "crm.space.sales",
      roles: [
        { id: "seller", name: "crm.role.seller", permissions: ["crm.Read", "crm"] },
        { id: "seller", name: "", permissions: ["*"] },
      ],
      defaultModules: ["CRM"],
    });
    const issues = spaceTemplateIssues([broken, productSpace, productSpace]);
    expect(issues).toEqual([
      "Space template product is declared more than once.",
      "Space template id Sales must be kebab-case.",
      "Space template Sales declares role seller more than once.",
      "Space template Sales: role seller has permission pattern crm.Read, expected *, *.action, module.* or module.action.",
      "Space template Sales: role seller has permission pattern crm, expected *, *.action, module.* or module.action.",
      "Space template Sales: role seller needs a name message key.",
      "Space template Sales: default module CRM must be kebab-case.",
    ]);
    expect(spaceTemplateIssues([], [{ id: "Boss", name: "x.y.z", permissions: [] }])).toEqual([
      "Organization roles: role id Boss must be kebab-case.",
    ]);
    expect(() => createAccessPolicy({ modules: [], templates: [broken] })).toThrow(
      KitManifestError,
    );
  });

  it("refuses a module made for a template that does not exist", () => {
    const crm = moduleOf("crm", { spaces: ["sales"] });
    expect(manifestIssues([crm, tickets], { templates: [productSpace, clientSpace] })).toEqual([
      "Module crm is made for space template sales, which does not exist.",
    ]);
    expect(manifestIssues([crm])).toEqual([]);
  });

  it("lists the core's permissions first, then modules' and connectors'", () => {
    const withConnector = createAccessPolicy({
      modules: [tickets],
      connectors: [
        {
          kind: "connector",
          id: "github",
          name: "GitHub",
          auth: { kind: "none" },
          permissions: ["github.read"],
          operations: [],
        } as never,
      ],
    });
    expect(withConnector.permissions).toEqual([
      ...CORE_PERMISSIONS,
      "tickets.read",
      "tickets.write",
      "tickets.move",
      "github.read",
    ]);
  });
});

describe("clientOnly permissions (KO-307)", () => {
  it("are taken back from every role outside the client template, wildcard roles included", () => {
    expect(policy.rolePermissions(owner)).not.toContain("idea.comment");
    expect(policy.rolePermissions(developer)).not.toContain("idea.comment");
    expect(policy.rolePermissions(client)).toContain("idea.comment");
  });

  it("do nothing for a module that declares none", () => {
    const plain = createAccessPolicy({
      modules: [moduleOf("idea", { permissions: ["idea.read", "idea.comment"] })],
    });
    expect(plain.rolePermissions(owner)).toContain("idea.comment");
  });

  it("must be permissions of the module itself", () => {
    const broken = moduleOf("idea", { permissions: ["idea.read"], clientOnly: ["idea.comment"] });
    expect(manifestIssues([broken]).join("\n")).toContain("clientOnly permission idea.comment");
  });
});
