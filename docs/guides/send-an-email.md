# Send an email

Koklo sends its emails through one port, `ctx.mail` (the Kit's `KitMail`). A module never talks to a mail server: it
asks for an email, the operation finishes, and the worker sends it a moment later. This guide is for a module that has
to write to a person; the platform's own emails (sign-in, invitation, client code) use the same path.

## 1. Ask for the email in an operation

```ts
await ctx.mail.send({
  to: { userId: person.id },        // or { email: "marie@example.com" } for an address with no account yet
  organizationId: ctx.organizationId, // its colours and default language apply
  content: {
    template: "notice",
    subject: { key: "notes.mail.sharedSubject", params: { title } },
    body: { key: "notes.mail.sharedBody", params: { title, author } },
    action: { label: { key: "notes.mail.open" }, url: `${publicUrl}/notes/${id}` },
  },
});
```

`send` only **queues** the email (pg-boss queue `core.mail`) and returns. It never waits for the mail server and never
fails because the mail server is down, so the operation succeeds either way. Do not wrap it in a `try` to "make sure":
if the queue itself is unreachable the database is too, and the operation fails like any other write.

The `content` is data, never a sentence ([ADR 0007](../adr/0007-languages-and-time-zones.md)):

| `template` | For | Data |
| --- | --- | --- |
| `signIn` | the sign-in email (Better Auth): one link and, when the sign-in accepts it, the 6-digit code | `url`, `code?`, `expiresInMinutes` |
| `invitation` | an invitation to an organization | `inviter`, `organization`, `url`, `expiresAt` (ISO instant) |
| `clientCode` | a client's 6-digit access code | `organization`, `code`, `expiresInMinutes` |
| `notice` | anything else a module has to say | `subject`, `body` (message keys of **your** catalog), optional `action` |

The first three belong to the platform: a module does not need them. For a `notice`, write the subject, the body and
the button label as message keys in the module's `fr.json` (the reference) and `en.json`, like any UI text. Blank lines
in the body make paragraphs. The worker writes the email, so it needs the module's catalog: list `<camelId>Messages` in
`installedMessages` (`apps/worker/src/modules.ts`) when the module is installed, next to `installedModules`. Names and titles typed by people go in `params`, never in the message.

## 2. What the worker does

- **Language and time zone**: the recipient's own, when the address is already a person of Koklo; else the
  organization's defaults; else those of the person who asked; else `en` and `UTC`. They are read when the email is
  *sent*, so a change made since applies. Dates are written in her time zone (`expiresAt` above).
- **Colours**: the organization's accent when it has one, Koklo's violet otherwise. The button text switches between
  night and white to stay readable.
- **Both bodies**: an HTML email (React Email, `core/mail/src/templates`) and its plain-text twin.
- **Retries**: if the SMTP server does not take the email, the job fails and pg-boss tries again, 8 times over about
  two hours (30 s, 1 min, 2 min, ... at most 1 h apart). A finished job is deleted after an hour, because it holds
  links and codes.
- **Nothing to retry**: an email whose link or code has expired (`signIn`, `clientCode`, `invitation`), whose person
  has been erased, or whose invitation was cancelled, accepted or deleted since (the job carries `invitationId`, checked
  when it runs) is dropped and logged, not sent late.
- **Erasure (GDPR)**: erasing a person deletes her emails that are still waiting in the queue (jobs of `core.mail` that
  are created, retrying or running, and whose data holds her address, her name, or is addressed to her account), in the
  same transaction as the rest of her data. An email already handed to the mail server cannot be recalled, and a
  finished job lingers in `pgboss.job` for up to an hour (it is deleted after `deleteAfterSeconds`), so that window
  is the only place left where an address can be found in the queue.

## 3. Test it

- In an operation test, give the context a queue and read it: `kitMailOf({ enqueue: async (job) => jobs.push(job) })`
  from `@koklo/mail` (see `apps/api/test/mail.integration.test.ts`).
- To see the real email, run `docker compose up -d` and `pnpm dev`: every email lands in Mailpit,
  <http://localhost:8025>.
- To test the rendering, call `renderMail(content, { email, preferences, brand })` and read `subject`, `html` and
  `text` (`core/mail/test/render.test.ts`). The retry behaviour has a test against a real pg-boss
  (`core/mail/test/mail.integration.test.ts`).

## Configuration

`KOKLO_SMTP_URL` (`smtps://user:password@host:465`) and `KOKLO_MAIL_FROM` (`Koklo <no-reply@example.com>`) are read by
the API and the worker. Without a server, development prints emails in the worker's terminal and a deployed instance
sends none (the email sign-in is not offered). See the README's settings.
