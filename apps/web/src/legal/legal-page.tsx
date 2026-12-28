import { EMPTY_OPERATOR, type Operator } from "@koklo/contract";
import { Icon } from "@koklo/ui";
import { type ReactNode, useEffect, useState } from "react";
import { FOOTER_LINKS, storedChoice } from "../account/sign-in-screen.tsx";
import { LocaleProvider, useLocale, useMessages } from "../lib/i18n.tsx";
import { type Block, NOTICE_SECTIONS, PRIVACY_SECTIONS, type Section } from "./content.ts";
import "./legal-page.css";
import { LEGAL_ROUTES } from "./routes.ts";

export type LegalKind = "privacy" | "legal";
export type LegalLanguage = "fr" | "en";

/** The brand mark and name are not translated; kept out of the JSX so the hard-coded text check stays strict. */
const BRAND_NAME = "Koklo";

const LICENSING_URL = `${FOOTER_LINKS.source}/blob/main/LICENSING.md`;

type Texts = Record<string, (params?: Record<string, string>) => string>;

/**
 * The facts of the operator as the sentences use them. A field left empty becomes a visible placeholder from the
 * catalog (in the page's language), and `unfilled` says whether any is left, for the banner.
 */
export function factsOf(
  operator: Operator,
  m: ReturnType<typeof useMessages>,
): { facts: Record<string, string>; unfilled: boolean } {
  const texts = m as unknown as Texts;
  let unfilled = false;
  const fact = (field: keyof Operator): string => {
    const value = operator[field]?.trim();
    if (value) return value;
    unfilled = true;
    return texts[`web.legal.placeholder.${field}`]?.() ?? "";
  };
  const facts = {
    operator: fact("name"),
    legalForm: fact("legalForm"),
    registration: fact("registration"),
    address: fact("address"),
    contact: fact("contactEmail"),
    director: fact("publicationDirector"),
    host: fact("hostName"),
    hostAddress: fact("hostAddress"),
    region: fact("hostRegion"),
    dpo: fact("dataProtectionContact"),
    authority: fact("supervisoryAuthority"),
    basis: fact("legalBasis"),
    backups: fact("backupRetention"),
    date: fact("lastUpdated"),
  };
  return {
    facts: {
      ...facts,
      updated: operator.lastUpdated?.trim()
        ? (texts["web.legal.updated"]?.({ date: facts.date }) ?? "")
        : "",
    },
    unfilled,
  };
}

function Blocks({
  blocks,
  facts,
  texts,
}: {
  blocks: readonly Block[];
  facts: Record<string, string>;
  texts: Texts;
}): ReactNode {
  return blocks.map((block) =>
    block.kind === "p" ? (
      <p key={block.key}>{texts[block.key]?.(facts)}</p>
    ) : (
      <ul key={block.keys.join()}>
        {block.keys.map((key) => (
          <li key={key}>{texts[key]?.(facts)}</li>
        ))}
      </ul>
    ),
  );
}

function Sections({
  sections,
  facts,
  texts,
}: {
  sections: readonly Section[];
  facts: Record<string, string>;
  texts: Texts;
}): ReactNode {
  return sections.map((section) => (
    <section key={section.id} aria-labelledby={`legal-${section.id}`}>
      <h2 id={`legal-${section.id}`}>{texts[section.title]?.()}</h2>
      <Blocks blocks={section.blocks} facts={facts} texts={texts} />
    </section>
  ));
}

/**
 * The privacy notice (`/privacy`) and the legal notice (`/legal`), KO-309: public, readable before any sign-in, in the
 * reader's language with a link to the other one. The text says what Koklo stores; the operator's own facts come from
 * the server (`/api/legal/operator`, set by `KOKLO_OPERATOR`) and show as placeholders until they are filled in.
 */
export function LegalPageContent({
  kind,
  operator = EMPTY_OPERATOR,
}: {
  kind: LegalKind;
  operator?: Operator;
}) {
  const m = useMessages();
  const locale = useLocale();
  const texts = m as unknown as Texts;
  const { facts, unfilled } = factsOf(operator, m);
  const language: LegalLanguage = locale.toLowerCase().startsWith("fr") ? "fr" : "en";
  const other: LegalLanguage = language === "fr" ? "en" : "fr";
  const own = kind === "privacy" ? "privacy" : "notice";
  const title = texts[`web.legal.${own}.title`]?.() ?? "";
  const sections = kind === "privacy" ? PRIVACY_SECTIONS : NOTICE_SECTIONS;
  const route = LEGAL_ROUTES[kind];
  const otherPage = kind === "privacy" ? LEGAL_ROUTES.legal : LEGAL_ROUTES.privacy;

  useEffect(() => {
    const previous = document.title;
    document.title = `${title} · ${BRAND_NAME}`;
    return () => {
      document.title = previous;
    };
  }, [title]);

  return (
    <div className="legal-page" data-theme={storedChoice()}>
      <header className="legal-bar">
        <a className="legal-back" href="/">
          <Icon name="arrow_back" directional />
          {m["web.legal.back"]()}
        </a>
        <nav aria-label={m["web.legal.navLabel"]()} className="legal-nav">
          <a href={`${otherPage}?lang=${language}`}>
            {m[kind === "privacy" ? "web.legal.link.legal" : "web.legal.link.privacy"]()}
          </a>
          <a href={`${route}?lang=${other}`} lang={other} hrefLang={other}>
            {m["web.legal.otherLanguage"]()}
          </a>
        </nav>
      </header>
      <main id="legal-main" className="legal-main" tabIndex={-1}>
        <h1>{title}</h1>
        <p className="legal-lead">{texts[`web.legal.${own}.lead`]?.()}</p>
        {unfilled ? (
          <div className="legal-placeholder" role="note">
            <Icon name="edit_note" />
            <p>
              <b>{m["web.legal.placeholder.title"]()}</b> {m["web.legal.placeholder.text"]()}
            </p>
          </div>
        ) : null}
        <Sections sections={sections} facts={facts} texts={texts} />
        {kind === "legal" ? (
          <p>
            <a href={LICENSING_URL}>{m["web.legal.notice.sourceLink"]()}</a>
          </p>
        ) : null}
      </main>
      <footer className="legal-foot">
        <span>{BRAND_NAME}</span>
      </footer>
    </div>
  );
}

/**
 * The operator's facts as the server serves them. Until they arrive nothing is shown, so the page never flashes its
 * "not finished" banner; if they cannot be read, the page shows its placeholders rather than nothing.
 */
export function useOperator(): Operator | undefined {
  const [operator, setOperator] = useState<Operator | undefined>(undefined);
  useEffect(() => {
    let live = true;
    fetch("/api/legal/operator")
      .then((response) => (response.ok ? (response.json() as Promise<Operator>) : EMPTY_OPERATOR))
      .catch(() => EMPTY_OPERATOR)
      .then((facts) => {
        if (live) setOperator({ ...EMPTY_OPERATOR, ...facts });
      });
    return () => {
      live = false;
    };
  }, []);
  return operator;
}

/** The route's component: the language comes from `?lang=` when given, else from the browser. */
export function LegalPage({ kind, lang }: { kind: LegalKind; lang?: LegalLanguage | undefined }) {
  const locale = useLocale();
  const operator = useOperator();
  if (!operator) return null;
  return (
    <LocaleProvider locale={lang ?? locale}>
      <LegalPageContent kind={kind} operator={operator} />
    </LocaleProvider>
  );
}
