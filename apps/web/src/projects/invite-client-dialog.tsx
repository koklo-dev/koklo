import type { ClientInvitationRole, ProjectClient } from "@koklo/contract";
import { operationErrorOf } from "@koklo/contract/client";
import { useShell } from "@koklo/shell";
import { Button, Icon, Modal, useAnnounce } from "@koklo/ui";
import { ORPCError } from "@orpc/client";
import { useMutation } from "@tanstack/react-query";
import { type FormEvent, useEffect, useId, useRef, useState } from "react";
import { useErrorText, useMessages } from "../lib/i18n.tsx";
import { useProjectServices } from "./services.ts";
import "./new-project.css";
import "./invite-client.css";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Field = "name" | "email" | "company";

const ROLES = [
  {
    id: "client",
    label: "web.projectInfo.invite.roleClient",
    detail: "web.projectInfo.invite.roleClientDetail",
  },
  {
    id: "business",
    label: "web.projectInfo.invite.roleViewer",
    detail: "web.projectInfo.invite.roleViewerDetail",
  },
] as const satisfies readonly { id: ClientInvitationRole; label: string; detail: string }[];

/** The fields a refused input is about, from the paths the API names (`email`, `company`...). */
function refusedFields(error: unknown): ReadonlySet<Field> {
  if (!(error instanceof ORPCError)) return new Set();
  const data = operationErrorOf(error);
  if (data?.key !== "kit.error.invalidInput") return new Set();
  const paths = typeof data.params.fields === "string" ? data.params.fields.split(",") : [];
  return new Set(
    paths.filter((path): path is Field => ["name", "email", "company"].includes(path)),
  );
}

export interface InviteClientDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly projectId: string;
  readonly projectName: string;
  /** A client named when the project was created, to invite now: the name and address are filled in. */
  readonly noted?:
    | { readonly name: string; readonly email: string; readonly company: string | null }
    | undefined;
  /** The invitation went: the page shows her line. */
  readonly onSent: (client: ProjectClient) => void;
}

/**
 * The window that invites a client to the project (board FinProjetInviterClient): her name and address, her company, and
 * the role she has. Spaces are never named: the company is only the group of people who see the same projects. Sending is
 * the person's confirmation of an email that gives access; what the server refuses is said under the field, and the
 * keyboard goes to the first one.
 */
export function InviteClientDialog({
  open,
  onOpenChange,
  projectId,
  projectName,
  noted,
  onSent,
}: InviteClientDialogProps) {
  const m = useMessages();
  const { layer } = useShell();
  const services = useProjectServices();
  const announce = useAnnounce();
  const errorText = useErrorText();
  const ids = useId();
  const nameRef = useRef<HTMLInputElement>(null);
  const fields = useRef<Partial<Record<Field, HTMLInputElement | null>>>({});
  const [name, setName] = useState(noted?.name ?? "");
  const [email, setEmail] = useState(noted?.email ?? "");
  const [company, setCompany] = useState(noted?.company ?? "");
  const [role, setRole] = useState<ClientInvitationRole>("client");
  const [problems, setProblems] = useState<ReadonlySet<Field>>(new Set());

  const send = useMutation({
    mutationFn: () =>
      services.inviteClient({
        projectId,
        name: name.trim(),
        email: email.trim(),
        company: company.trim(),
        role,
      }),
    onSuccess: (client) => {
      // A person already on the client side is not mailed: the project is shared with her at once.
      announce(
        m[
          client.state === "joined"
            ? "web.projectInfo.invite.shared"
            : "web.projectInfo.invite.sent"
        ]({ name: client.name }),
      );
      onSent(client);
      onOpenChange(false);
    },
    onError: (error) => {
      const refused = refusedFields(error);
      if (refused.size > 0) {
        setProblems(refused);
        const first = (["name", "email", "company"] as const).find((key) => refused.has(key));
        if (first) fields.current[first]?.focus();
      }
    },
  });

  const resetSend = send.reset;
  // A window opened again starts from what it is given, not from what was typed the last time.
  useEffect(() => {
    if (!open) return;
    setName(noted?.name ?? "");
    setEmail(noted?.email ?? "");
    setCompany(noted?.company ?? "");
    setRole("client");
    setProblems(new Set());
    // The refusal of the last attempt belongs to what was typed then, not to this window.
    resetSend();
  }, [open, noted, resetSend]);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (send.isPending) return;
    const found = new Set<Field>();
    if (name.trim() === "") found.add("name");
    if (!EMAIL.test(email.trim())) found.add("email");
    if (company.trim() === "") found.add("company");
    setProblems(found);
    const first = (["name", "email", "company"] as const).find((key) => found.has(key));
    if (first) {
      fields.current[first]?.focus();
      return;
    }
    send.mutate();
  };

  // What the server said about the address (already in, already invited, too many emails) is not a field's format.
  const general =
    send.isError && refusedFields(send.error).size === 0
      ? operationErrorOf(send.error)
        ? errorText(send.error)
        : m["web.projectInfo.invite.failed"]()
      : undefined;
  const error = (field: Field, message: string) =>
    problems.has(field) ? (
      <span id={`${ids}-${field}-error`} className="np-error" role="alert">
        {message}
      </span>
    ) : null;
  const described = (field: Field, ...others: string[]) =>
    [problems.has(field) ? `${ids}-${field}-error` : "", ...others].filter(Boolean).join(" ") ||
    undefined;
  const input = (field: Field) => (element: HTMLInputElement | null) => {
    fields.current[field] = element;
    if (field === "name") nameRef.current = element;
  };

  return (
    <Modal
      open={open}
      onOpenChange={(next) => {
        if (!send.isPending) onOpenChange(next);
      }}
      title={m["web.projectInfo.invite.title"]()}
      subtitle={m["web.projectInfo.invite.subtitle"]({ project: projectName })}
      glyph="storefront"
      closeLabel={m["web.projectInfo.invite.close"]()}
      lift={260}
      container={layer}
      initialFocus={nameRef}
      className="np-modal"
    >
      <form className="np-form ic-form" onSubmit={submit} noValidate>
        <div className="np-pair ic-pair">
          <div className="np-field">
            <label htmlFor={`${ids}-name`} className="np-label">
              {m["web.projectInfo.invite.name"]()}
            </label>
            <div className="np-input" data-invalid={problems.has("name") || undefined}>
              <input
                id={`${ids}-name`}
                ref={input("name")}
                value={name}
                onChange={(event) => setName(event.target.value)}
                maxLength={100}
                autoComplete="off"
                aria-required="true"
                aria-invalid={problems.has("name") ? true : undefined}
                aria-describedby={described("name")}
              />
            </div>
            {error("name", m["web.projectInfo.invite.errorName"]())}
          </div>
          <div className="np-field">
            <label htmlFor={`${ids}-email`} className="np-label">
              {m["web.projectInfo.invite.email"]()}
            </label>
            <div className="np-input" data-invalid={problems.has("email") || undefined}>
              <input
                id={`${ids}-email`}
                ref={input("email")}
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                maxLength={254}
                autoComplete="off"
                aria-required="true"
                aria-invalid={problems.has("email") ? true : undefined}
                aria-describedby={described("email")}
              />
            </div>
            {error("email", m["web.projectInfo.invite.errorEmail"]())}
          </div>
        </div>
        <div className="np-field">
          <label htmlFor={`${ids}-company`} className="np-label">
            {m["web.projectInfo.invite.company"]()}
          </label>
          <div className="np-input" data-invalid={problems.has("company") || undefined}>
            <input
              id={`${ids}-company`}
              ref={input("company")}
              value={company}
              onChange={(event) => setCompany(event.target.value)}
              maxLength={100}
              autoComplete="off"
              aria-required="true"
              aria-invalid={problems.has("company") ? true : undefined}
              aria-describedby={described("company")}
            />
          </div>
          {error("company", m["web.projectInfo.invite.errorCompany"]())}
        </div>
        <fieldset className="ic-roles">
          <legend className="np-label np-legend">{m["web.projectInfo.invite.role"]()}</legend>
          {ROLES.map((entry) => (
            <label key={entry.id} className="ic-role">
              <input
                type="radio"
                name={`${ids}-role`}
                checked={role === entry.id}
                onChange={() => setRole(entry.id)}
              />
              <Icon
                name={role === entry.id ? "radio_button_checked" : "radio_button_unchecked"}
                size={20}
                className="ic-role__icon"
              />
              <span className="ic-role__text">
                <span className="ic-role__label">{m[entry.label]()}</span>
                <span className="ic-role__detail">{m[entry.detail]()}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <p className="ic-note">
          <Icon name="pin" size={20} />
          <span>{m["web.projectInfo.invite.note"]()}</span>
        </p>
        {general ? (
          <p className="np-error np-failure" role="alert">
            {general}
          </p>
        ) : null}
        <div className="np-footer">
          <span className="np-foot">{m["web.projectInfo.invite.valid"]()}</span>
          {send.isPending ? (
            <span id={`${ids}-busy`} className="ko-visually-hidden">
              {m["web.projectInfo.invite.pendingHint"]()}
            </span>
          ) : null}
          <Button
            variant="quiet"
            className="np-action"
            aria-disabled={send.isPending ? "true" : undefined}
            aria-describedby={send.isPending ? `${ids}-busy` : undefined}
            onClick={() => {
              if (send.isPending) return;
              onOpenChange(false);
            }}
          >
            {m["web.projectInfo.invite.cancel"]()}
          </Button>
          <Button
            type="submit"
            variant="primary"
            className="np-action np-action--primary"
            aria-disabled={send.isPending ? "true" : undefined}
            aria-describedby={send.isPending ? `${ids}-busy` : undefined}
          >
            {send.isPending
              ? m["web.projectInfo.invite.sending"]()
              : m["web.projectInfo.invite.send"]()}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
