import { describe, expect, it } from "vitest";
import {
  addressesIn,
  canActOn,
  isAddress,
  isAlone,
  type Member,
  rolesToInvite,
  rolesToOffer,
  rowsOfProposal,
  sectionOfPath,
  waitingInvitations,
} from "../src/domain/team.ts";

const member = (id: string, role: Member["role"], you = false): Member => ({
  id,
  name: id,
  email: `${id}@example.com`,
  role,
  lastSeenAt: null,
  you,
});

describe("team domain", () => {
  it("picks the page from the window path", () => {
    expect(sectionOfPath("/")).toBe("members");
    expect(sectionOfPath("/invitations")).toBe("invitations");
    expect(sectionOfPath("/roles")).toBe("roles");
    expect(sectionOfPath("/elsewhere")).toBe("members");
  });

  it("is alone with one member", () => {
    expect(isAlone([member("awa", "owner")])).toBe(true);
    expect(isAlone([member("awa", "owner"), member("lea", "designer")])).toBe(false);
  });

  it("offers the Owner role to an Owner only, and never the role already held", () => {
    const awa = member("awa", "owner", true);
    const moussa = member("moussa", "admin", true);
    const lea = member("lea", "designer");
    expect(rolesToOffer(lea, awa)).toEqual(["owner", "admin", "dev"]);
    expect(rolesToOffer(lea, moussa)).toEqual(["admin", "dev"]);
  });

  it("lets only an Owner act on an Owner", () => {
    const awa = member("awa", "owner");
    expect(canActOn(awa, member("moussa", "admin"))).toBe(false);
    expect(canActOn(awa, member("zoe", "owner"))).toBe(true);
    expect(canActOn(member("lea", "designer"), member("moussa", "admin"))).toBe(true);
  });

  it("counts the invitations not yet accepted", () => {
    const base = {
      id: "1",
      email: "a@b.c",
      role: "dev" as const,
      expiresAt: "2026-02-09T00:00:00Z",
      invitedBy: "Awa",
    };
    expect(
      waitingInvitations([
        { ...base, status: "accepted" },
        { ...base, id: "2", status: "pending" },
        { ...base, id: "3", status: "expired" },
      ]).map((invitation) => invitation.id),
    ).toEqual(["2", "3"]);
  });

  it("cuts what is typed into lower-case addresses", () => {
    expect(
      addressesIn("Lea@Example.com, karim@example.com; Awa <awa@example.com>\nmoussa@example.com"),
    ).toEqual(["lea@example.com", "karim@example.com", "awa@example.com", "moussa@example.com"]);
    expect(isAddress("lea@example.com")).toBe(true);
    expect(isAddress("lea@example")).toBe(false);
    expect(isAddress("lea example.com")).toBe(false);
    // The platform's own rule (`z.email()`): what it refuses, the form refuses.
    expect(isAddress("lea..martin@example.com")).toBe(false);
    expect(isAddress(`${"a".repeat(250)}@example.com`)).toBe(false);
  });

  it("offers the Owner role to an Owner only", () => {
    expect(rolesToInvite(member("a", "owner"))).toContain("owner");
    expect(rolesToInvite(member("b", "admin"))).not.toContain("owner");
    expect(rolesToInvite(undefined)).not.toContain("owner");
  });

  it("reads the rows of a proposal's invite cards and ignores the rest", () => {
    const rows = rowsOfProposal({
      status: "proposal",
      message: null,
      items: [
        {
          id: "1",
          accept: {
            operation: "team.invite",
            input: {
              invitations: [
                { email: "a@example.com", role: "dev" },
                { email: "b@example.com", role: "root" },
              ],
            },
          },
        },
        { id: "2", accept: { operation: "other.thing", input: {} } },
      ],
      questions: [],
      leftOut: [],
      notices: [],
    });
    expect(rows).toEqual([{ email: "a@example.com", role: "dev" }]);
  });
});
