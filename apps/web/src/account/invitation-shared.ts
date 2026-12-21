import type { PublicInvitation } from "@koklo/contract";
import { ORPCError } from "@orpc/client";

/** A refusal of the public routes, with the message key and parameters the server gave (the 429 of the limits). */
export class PublicCallError extends Error {
  readonly status: number;
  readonly key?: string;
  readonly params?: Record<string, string | number>;
  constructor(status: number, body: { key?: unknown; params?: unknown } | undefined) {
    super(`The request was refused (HTTP ${status})`);
    this.status = status;
    if (typeof body?.key === "string") this.key = body.key;
    if (body?.params && typeof body.params === "object") {
      this.params = body.params as Record<string, string | number>;
    }
  }
}

export async function failureOf(response: Response): Promise<PublicCallError> {
  const body = (await response.json().catch(() => undefined)) as
    | { key?: unknown; params?: unknown }
    | undefined;
  return new PublicCallError(response.status, response.status === 429 ? body : undefined);
}

export const isRateLimited = (error: unknown) =>
  error instanceof PublicCallError && error.status === 429;

/** What the page of the link says of the invitation, before any sign-in (`GET /api/invitations/<id>`). */
export async function fetchInvitation(id: string): Promise<PublicInvitation> {
  const response = await fetch(`/api/invitations/${encodeURIComponent(id)}`, {
    headers: { accept: "application/json" },
  });
  if (!response.ok) throw await failureOf(response);
  return (await response.json()) as PublicInvitation;
}

/** "Demander un nouveau lien": tells the team (`POST /api/invitations/<id>/ask`); the answer is the same for any id. */
export async function askForNewInvitation(id: string): Promise<void> {
  const response = await fetch(`/api/invitations/${encodeURIComponent(id)}/ask`, {
    method: "POST",
  });
  if (!response.ok) throw await failureOf(response);
}

/** The key of the refusal a call came back with, if it was one of the invitation's. */
export function refusalKeyOf(error: unknown): string | undefined {
  return error instanceof ORPCError ? (error.data as { key?: string } | undefined)?.key : undefined;
}

/**
 * "Recevoir mon code" (KO-305): asks for the 6-digit code of a client's invitation (`POST /api/invitations/<id>/code`).
 * No address goes with it: the code is sent to the one the invitation is written for. The answer is the same for any id.
 */
export async function askForClientCode(id: string): Promise<void> {
  const response = await fetch(`/api/invitations/${encodeURIComponent(id)}/code`, {
    method: "POST",
  });
  if (!response.ok) throw await failureOf(response);
}

/** Whether an invitation is the client side's (a Client or a Viewer of a project): it signs in with a code only. */
export const isClientInvitation = (invitation: { role: string | null }): boolean =>
  invitation.role === "client" || invitation.role === "business";
