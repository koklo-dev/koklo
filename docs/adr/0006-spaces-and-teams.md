# 0006 — Organization, spaces and teams: partitioning from the foundation

- **Status**: accepted on 2026-12-13 (Jo's decision)
- **Builds on**: [0004](0004-modules-and-kit.md) (modules and Kit), [0005](0005-one-operation-three-doors.md)
  (one operation, three doors)

## Context
Koklo starts with project tracking between a product team (an agency, or a company's IT department) and its clients.
Jo's vision goes further: gradually bring in every process of a company (sales, finance…), first for SMEs, later for
large groups. So we need partitioning: who sees which apps and which data, and how these groups talk to each other.
Until now, the model knew one organization, projects and six flat roles; the client was a guest of a project.

## Decision
- **Three levels**: Organization › Spaces › Teams.
  - The **organization** is the account: billing, key vault, administrators (Owner, Admin).
  - A **space** (`space` in code) groups people, apps and data that belong together. It is created from a **space
    template** that sets its roles and default apps. Templates shipped at first: **Product** (`product`: idea,
    framing, mockups, tickets, delivery) and **Client** (`client`: what was requested, to validate, to try). Finance,
    Sales or others will come as new templates, brought by modules.
  - A **team** is an optional sub-group of a space ("Mobile", "Key accounts"), used to assign and filter, never to
    grant extra permissions.
- **The client is a space.** In an agency, each client company has its Client space (Salon Lumière, with Marie); a
  project of the Product space is **shared** with that space. In an SME, the Client space is simply called Business or
  Sales department: same mechanism. The Client role (validates) and the Viewer role (reads) are roles of the Client
  space.
- **Scoped permissions**: a grant links a person, a scope (organization, space or project) and a role. Effective
  permissions on a resource are the union of the roles on the scopes that contain it. The permission list stays the
  one from ADR 0005 (`module.read`, `module.write`, `module.<action>`), the same for people, their agents and catalog
  apps.
- **Apps per space**: a module is enabled for a space, not for the whole organization. A permission only takes effect
  in a space where its module is enabled. A person's desktop shows the apps of their spaces.
- **Data**: every module table carries `organization_id` and, except for organization-wide data, `space_id`. The Kit
  context filters by organization and by the spaces the person can access.
- **Between spaces**: a space never reads another space's data directly. It goes through **shares** (a resource
  exposed to another space, with its shared view: today's "client view" of a module) and through Kit operations and
  events.
- **Agents and tokens**: an agent token carries its person's permissions and can be restricted to one space.

## Consequences
- For v0.1.0, nothing changes on screen: when an organization is created, its Product space is created; when a client
  is invited, their Client space is created or chosen. As long as a person has a single space, the notion stays
  invisible.
- Two screens must be designed before spaces are shown: the space switcher and space management (create from a
  template, lead, enabled apps, members, teams).
- The six current roles are split as follows: Owner and Admin on the organization; Developer and Designer in the
  Product space; Client and Viewer in the Client space. A future space template brings its own roles.
- The Kit gains `defineSpaceTemplate` (roles, default apps) and manifests say which space templates a module is for.
- Estimated cost: two to three days in sprint 0 (KO-006, KO-008), a few adjustments in sprints 1 and 3.
