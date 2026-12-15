import type { GitOwner } from "./git-owner.ts";

/**
 * Installation of the App visible to a user (user token, ADR 0009). `externalId` is
 * the provider's identifier; `ownerKind` and `ownerLogin` are read from it, never inferred.
 */
export type GitUserInstallation = {
  readonly externalId: string;
  readonly ownerKind: GitOwner["kind"];
  readonly ownerLogin: string;
};

/**
 * Link of the user authenticated by their token with the owner of an installation:
 * `self` (personal account: it is them), `admin` (active administrator of the organization),
 * `member` (active member without administration rights) or `none` (no link, pending invitation
 * included). Only `self` and `admin` prove ownership of an installation.
 */
export type UserOwnerRole = "self" | "admin" | "member" | "none";
