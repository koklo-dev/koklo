/**
 * The structure of the two legal pages: sections of paragraphs and lists, each made of catalog keys
 * (`web.legal.<page>.<section>.<part>`), so every word is in `fr.json` and `en.json`. A test checks that each key exists
 * in both catalogs and that no catalog key of the pages is left unused.
 */
export type Block =
  | { readonly kind: "p"; readonly key: string }
  | { readonly kind: "list"; readonly keys: readonly string[] };

export interface Section {
  readonly id: string;
  readonly title: string;
  readonly blocks: readonly Block[];
}

const p = (key: string): Block => ({ kind: "p", key });
const list = (...keys: string[]): Block => ({ kind: "list", keys });

const privacy = (section: string, part: string) => `web.legal.privacy.${section}.${part}`;
const notice = (section: string, part: string) => `web.legal.notice.${section}.${part}`;

export const PRIVACY_SECTIONS: readonly Section[] = [
  {
    id: "who",
    title: privacy("who", "title"),
    blocks: [p(privacy("who", "operator")), p(privacy("who", "software"))],
  },
  {
    id: "data",
    title: privacy("data", "title"),
    blocks: [
      p(privacy("data", "intro")),
      list(
        privacy("data", "account"),
        privacy("data", "signIn"),
        privacy("data", "organization"),
        privacy("data", "content"),
        privacy("data", "koklo"),
        privacy("data", "activity"),
        privacy("data", "aiUsage"),
        privacy("data", "emails"),
      ),
    ],
  },
  {
    id: "why",
    title: privacy("why", "title"),
    blocks: [
      p(privacy("why", "intro")),
      list(privacy("why", "service"), privacy("why", "security"), privacy("why", "emails")),
      p(privacy("why", "never")),
      p(privacy("why", "basis")),
    ],
  },
  {
    id: "ai",
    title: privacy("ai", "title"),
    blocks: [
      p(privacy("ai", "calls")),
      p(privacy("ai", "key")),
      p(privacy("ai", "client")),
      p(privacy("ai", "provider")),
    ],
  },
  {
    id: "cookies",
    title: privacy("cookies", "title"),
    blocks: [
      p(privacy("cookies", "session")),
      p(privacy("cookies", "storage")),
      p(privacy("cookies", "none")),
    ],
  },
  {
    id: "recipients",
    title: privacy("recipients", "title"),
    blocks: [
      p(privacy("recipients", "intro")),
      list(
        privacy("recipients", "team"),
        privacy("recipients", "client"),
        privacy("recipients", "operator"),
        privacy("recipients", "host"),
        privacy("recipients", "mail"),
        privacy("recipients", "ai"),
        privacy("recipients", "github"),
      ),
    ],
  },
  {
    id: "hosting",
    title: privacy("hosting", "title"),
    blocks: [p(privacy("hosting", "where"))],
  },
  {
    id: "retention",
    title: privacy("retention", "title"),
    blocks: [
      list(
        privacy("retention", "expired"),
        privacy("retention", "exports"),
        privacy("retention", "account"),
        privacy("retention", "former"),
      ),
      p(privacy("retention", "backups")),
    ],
  },
  {
    id: "rights",
    title: privacy("rights", "title"),
    blocks: [
      p(privacy("rights", "intro")),
      list(
        privacy("rights", "access"),
        privacy("rights", "erase"),
        privacy("rights", "rectify"),
        privacy("rights", "object"),
      ),
      p(privacy("rights", "how")),
      p(privacy("rights", "complaint")),
    ],
  },
  {
    id: "changes",
    title: privacy("changes", "title"),
    blocks: [p(privacy("changes", "text"))],
  },
];

export const NOTICE_SECTIONS: readonly Section[] = [
  {
    id: "publisher",
    title: notice("publisher", "title"),
    blocks: [
      list(
        notice("publisher", "name"),
        notice("publisher", "form"),
        notice("publisher", "registration"),
        notice("publisher", "address"),
        notice("publisher", "contact"),
        notice("publisher", "director"),
      ),
    ],
  },
  {
    id: "host",
    title: notice("host", "title"),
    blocks: [list(notice("host", "name"), notice("host", "address"), notice("host", "region"))],
  },
  {
    id: "software",
    title: notice("software", "title"),
    blocks: [
      p(notice("software", "what")),
      p(notice("software", "licence")),
      p(notice("software", "name")),
    ],
  },
  {
    id: "content",
    title: notice("content", "title"),
    blocks: [p(notice("content", "text"))],
  },
  {
    id: "contact",
    title: notice("contact", "title"),
    blocks: [p(notice("contact", "text"))],
  },
];

/** Every message key the pages use besides the sections' (titles, banner, navigation). */
export const PAGE_KEYS = [
  "web.legal.privacy.title",
  "web.legal.privacy.lead",
  "web.legal.notice.title",
  "web.legal.notice.lead",
] as const;

export function keysOf(sections: readonly Section[]): string[] {
  return sections.flatMap((section) => [
    section.title,
    ...section.blocks.flatMap((block) => (block.kind === "p" ? [block.key] : [...block.keys])),
  ]);
}
