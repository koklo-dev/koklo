import { describe, expect, it } from "vitest";
import {
  canActOn,
  isAlone,
  type Member,
  rolesToOffer,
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
});
