import { canonicalTimeZone, interfaceLanguage, LOCALES } from "@koklo/kit";
import { createFormatter } from "@koklo/kit/format";
import { avatarToneOf } from "@koklo/shell";
import { FormatProvider, Icon } from "@koklo/ui";
import { type KeyboardEvent, useEffect, useId, useMemo, useRef, useState } from "react";
import { LocaleProvider, useLocale, useMessages } from "../lib/i18n.tsx";
import {
  allZones,
  cityOf,
  countryName,
  localTime,
  offsetLabel,
  offsetMinutes,
  searchZones,
  type ZoneEntry,
} from "../lib/time-zones.ts";
import "./language-step.css";
import { SignInFrame } from "./sign-in-screen.tsx";
import { firstNameOf, type PersonView, personOf, useFocusOnMount } from "./welcome-screen.tsx";

/**
 * The "Langue et heure" step (ADR 0007, KO-110): interface language, time zone and format region, already filled from
 * the browser, confirmed in one click. One component for the three arrivals, which differ by their header and button
 * only: the agency owner (FinMiseEnRouteLangue, FinMiseEnRouteFuseau), an invited member (FinInvitationLangue, KO-303)
 * and a client after her code (FinMarieLangue, KO-305, without the formats).
 */
export type LanguageStepVariant = "owner" | "member" | "client";

/** What the person confirms: the arguments of `account.setPreferences`. */
export interface LanguageStepValues {
  readonly locale: string;
  readonly timeZone: string;
  /** The zone follows the browser (the switch is on) or stays the chosen one wherever the browser goes. */
  readonly timeZoneAutomatic: boolean;
  /** Absent for the client's short version, which has no formats: her saved region stays as it is. */
  readonly formatRegion?: string;
}

/** What the browser says: the starting point of the step. */
export interface DetectedPreferences {
  /** The interface language the browser's languages negotiate to. */
  readonly locale: string;
  readonly timeZone: string;
  /** The browser's own first language tag (`navigator.language`, `fr-FR`): the format region comes from it. */
  readonly formatLocale?: string | undefined;
}

/** The most results the list shows; one more found means the search is capped. */
const RESULT_LIMIT = 50;
/** The list's inner padding in px (language-step.css), kept around the active option when it scrolls. */
const LIST_PADDING = 6;

/** The step the owner is on in the onboarding. */
export const OWNER_STEP = { step: 2, total: 4 } as const;

/** Regions whose formats are offered (an ISO 3166 code), with the currency of the example amount. */
const REGION_CURRENCIES: Readonly<Record<string, string>> = {
  FR: "EUR",
  BE: "EUR",
  LU: "EUR",
  MC: "EUR",
  DE: "EUR",
  ES: "EUR",
  IT: "EUR",
  PT: "EUR",
  NL: "EUR",
  IE: "EUR",
  AT: "EUR",
  CH: "CHF",
  CA: "CAD",
  GB: "GBP",
  US: "USD",
  AU: "AUD",
  NZ: "NZD",
  IN: "INR",
  ZA: "ZAR",
  NG: "NGN",
  GH: "GHS",
  KE: "KES",
  MA: "MAD",
  DZ: "DZD",
  TN: "TND",
  HT: "HTG",
  CD: "CDF",
  MG: "MGA",
  GN: "GNF",
  TG: "XOF",
  BJ: "XOF",
  CI: "XOF",
  SN: "XOF",
  ML: "XOF",
  BF: "XOF",
  NE: "XOF",
  CM: "XAF",
  GA: "XAF",
  CG: "XAF",
};

/** The sample the formats example shows, whatever the day: Tuesday 3 March 2026, 14:30, and 1,234.56. */
const SAMPLE_INSTANT = "2026-03-03T14:30:00Z";
const SAMPLE_AMOUNT = 123_456;

/** A language's name in that language, capitalized (`Français`, `English`). */
export function nativeName(language: string): string {
  const name = new Intl.DisplayNames(language, { type: "language" }).of(language) ?? language;
  return name.charAt(0).toLocaleUpperCase(language) + name.slice(1);
}

const regionOfTag = (tag: string): string | null => {
  try {
    const locale = new Intl.Locale(tag);
    return locale.region ?? locale.maximize().region ?? null;
  } catch {
    return null;
  }
};

/** The locale to save: the language with the region of the formats (`fr-FR`, `en-GB`). */
function localeOf(language: string, region: string | null): string {
  try {
    return new Intl.Locale(language, region ? { region } : {}).toString();
  } catch {
    return language;
  }
}

/** The example under the region: a date, a time and an amount in the formats the person would get. */
export function formatExample(
  language: string,
  region: string | null,
): { date: string; amount?: string } {
  const format = createFormatter(localeOf(language, region), "UTC");
  const date = format.dateTime(SAMPLE_INSTANT, {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
  const currency = region ? REGION_CURRENCIES[region] : undefined;
  return currency ? { date, amount: format.money({ amount: SAMPLE_AMOUNT, currency }) } : { date };
}

function useNow(fixed: Date | undefined): Date {
  const [now, setNow] = useState(() => fixed ?? new Date());
  useEffect(() => {
    if (fixed) return;
    const timer = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(timer);
  }, [fixed]);
  return fixed ?? now;
}

/** A native select dressed like the boards' fields: the chevron, and a tag on the language the browser asked for. */
function Field({
  id,
  label,
  help,
  children,
}: {
  id: string;
  label: string;
  help?: string | undefined;
  children: React.ReactNode;
}) {
  return (
    <div className="langstep-field">
      <label className="langstep-label" htmlFor={id}>
        {label}
      </label>
      {children}
      {help ? (
        <span className="langstep-help" id={`${id}-help`}>
          {help}
        </span>
      ) : null}
    </div>
  );
}

function TimeZonePicker({
  zone,
  detected,
  now,
  label,
  onPick,
  help,
  labelId,
  initialQuery,
}: {
  zone: string;
  detected: string;
  now: Date;
  label: string;
  onPick: (zone: ZoneEntry) => void;
  help: string;
  labelId: string;
  /** Opens the list on a search: the demo page's way to show the list open. */
  initialQuery?: string | undefined;
}) {
  const m = useMessages();
  const locale = useLocale();
  const [open, setOpen] = useState(initialQuery !== undefined);
  const [query, setQuery] = useState(initialQuery ?? "");
  const [active, setActive] = useState(0);
  const trigger = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const restoreFocus = useRef(false);
  const skipFocus = useRef(initialQuery !== undefined);
  const listId = useId();
  const zones = useMemo(() => allZones(now), [now]);
  const found = useMemo(() => {
    if (query.trim() === "") {
      const first = [zone, detected].filter((id, index, ids) => ids.indexOf(id) === index);
      return zones.filter((entry) => first.includes(entry.id));
    }
    return searchZones(zones, query, locale, RESULT_LIMIT + 1);
  }, [zones, query, zone, detected, locale]);
  const capped = found.length > RESULT_LIMIT;
  const results = capped ? found.slice(0, RESULT_LIMIT) : found;

  // The active option stays in view when the keys move it down or up the list.
  const activeKey = results[active]?.id;
  // biome-ignore lint/correctness/useExhaustiveDependencies: the list changing is what brings the active option back.
  useEffect(() => {
    const option = activeKey ? document.getElementById(`${listId}-${activeKey}`) : null;
    const box = option?.parentElement;
    if (!(option && box)) return;
    // Like scrollIntoView({ block: "nearest" }), but only the list moves: the page never jumps.
    const margin = option.offsetTop - box.scrollTop;
    if (margin < 0) box.scrollTop = option.offsetTop - LIST_PADDING;
    else if (margin + option.offsetHeight > box.clientHeight)
      box.scrollTop = option.offsetTop + option.offsetHeight - box.clientHeight + LIST_PADDING;
  }, [activeKey, found, listId]);

  useEffect(() => {
    if (open) {
      if (skipFocus.current) skipFocus.current = false;
      else input.current?.focus();
    } else if (restoreFocus.current) {
      restoreFocus.current = false;
      trigger.current?.focus();
    }
  }, [open]);

  const close = () => {
    restoreFocus.current = true;
    setOpen(false);
    setQuery("");
  };
  const pick = (entry: ZoneEntry) => {
    onPick({ ...entry, id: canonicalTimeZone(entry.id) ?? entry.id });
    close();
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive((index) => Math.min(index + 1, results.length - 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((index) => Math.max(index - 1, 0));
    } else if (event.key === "Home") {
      event.preventDefault();
      setActive(0);
    } else if (event.key === "End") {
      event.preventDefault();
      setActive(Math.max(results.length - 1, 0));
    } else if (event.key === "Enter") {
      // Enter picks the highlighted zone; it never submits the step from inside the search.
      event.preventDefault();
      const entry = results[active];
      if (entry) pick(entry);
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close();
    }
  };

  const current = zones.find((entry) => entry.id === zone);
  const offset = offsetLabel(current?.offset ?? offsetMinutes(zone, now));
  if (!open) {
    return (
      <>
        <button
          type="button"
          id={`${labelId}-field`}
          ref={trigger}
          className="langstep-control"
          aria-haspopup="listbox"
          aria-expanded="false"
          aria-labelledby={`${labelId} ${labelId}-field-value`}
          aria-describedby={`${labelId}-help`}
          onClick={() => {
            setActive(0);
            setOpen(true);
          }}
        >
          <span className="langstep-control-value" id={`${labelId}-field-value`}>
            <span className="langstep-control-text">
              {cityOf(zone)}{" "}
              <span className="langstep-muted">{m["web.langStep.withOffset"]({ offset })}</span>
            </span>
            <span className="langstep-clock">
              {m["web.langStep.itIs"]({ time: localTime(zone, now, locale) })}
            </span>
          </span>
          <Icon className="langstep-chevron" name="expand_more" size={20} />
        </button>
        <span className="langstep-help" id={`${labelId}-help`}>
          {help}
        </span>
      </>
    );
  }
  const activeId = results[active] ? `${listId}-${results[active].id}` : undefined;
  return (
    <div className="langstep-search">
      <div className="langstep-search-bar">
        <Icon name="search" size={20} className="langstep-chevron" />
        <input
          ref={input}
          type="text"
          role="combobox"
          aria-label={label}
          aria-expanded="true"
          aria-controls={results.length > 0 ? listId : undefined}
          placeholder={m["web.langStep.placeholder"]()}
          aria-autocomplete="list"
          aria-activedescendant={activeId}
          aria-describedby={`${listId}-hint`}
          autoComplete="off"
          spellCheck={false}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
          onBlur={(event) => {
            // Leaving the field by Tab or a click elsewhere closes the list, keeping the zone as it was.
            if (!event.currentTarget.closest(".langstep-search")?.contains(event.relatedTarget)) {
              setOpen(false);
              setQuery("");
            }
          }}
        />
        <span className="langstep-count" role="status">
          {query.trim() === ""
            ? ""
            : capped
              ? m["web.langStep.resultsCapped"]({ count: RESULT_LIMIT })
              : m["web.langStep.results"]({ count: results.length })}
        </span>
      </div>
      {results.length === 0 ? (
        <p className="langstep-empty">{m["web.langStep.noResult"]({ query: query.trim() })}</p>
      ) : null}
      <div
        className="langstep-options"
        role="listbox"
        id={listId}
        aria-label={m["web.langStep.zoneList"]()}
        hidden={results.length === 0}
      >
        {results.map((entry, index) => {
          const country = countryName(entry.country, locale);
          return (
            // biome-ignore lint/a11y/useKeyWithClickEvents lint/a11y/useFocusableInteractive: the focus stays on the search field (aria-activedescendant), which takes the keys.
            <div
              key={entry.id}
              id={`${listId}-${entry.id}`}
              role="option"
              aria-selected={index === active}
              className={
                index === active ? "langstep-option langstep-option--active" : "langstep-option"
              }
              onMouseDown={(event) => event.preventDefault()}
              onMouseMove={() => setActive(index)}
              onClick={() => pick(entry)}
            >
              <span className="langstep-option-text">
                <span className="langstep-option-city">{entry.city}</span>
                <span className="langstep-option-sub">
                  {country
                    ? m["web.langStep.placeAndOffset"]({
                        place: country,
                        offset: offsetLabel(entry.offset),
                      })
                    : offsetLabel(entry.offset)}
                </span>
              </span>
              <span className="langstep-option-time">{localTime(entry.id, now, locale)}</span>
            </div>
          );
        })}
      </div>
      <p className="langstep-search-hint" id={`${listId}-hint`}>
        {m["web.langStep.searchHint"]()}
      </p>
    </div>
  );
}

export interface LanguageStepProps {
  variant: LanguageStepVariant;
  /** Who is confirming: her avatar sits in the corner, and the member and client versions greet her by name. */
  person: PersonView;
  /** The line above the title of the member and client versions: the organization and her role, or the portal. */
  context?: string | undefined;
  detected: DetectedPreferences;
  onConfirm: (values: LanguageStepValues) => void;
  /** The save is under way: the button waits. */
  saving?: boolean | undefined;
  /** What went wrong with the save, said and kept on the screen. */
  error?: string | undefined;
  /** A fixed "now", for the demo page and the screen comparison. */
  now?: Date | undefined;
  /** The search the demo page opens on. */
  demoQuery?: string | undefined;
}

/** The step: its choices are a draft until the button confirms them; changing the language re-renders it at once. */
export function LanguageStep(props: LanguageStepProps) {
  const { detected, variant } = props;
  const detectedZone = canonicalTimeZone(detected.timeZone) ?? "UTC";
  const detectedLanguage = interfaceLanguage(detected.locale) ?? "en";
  // The region of the formats is the browser's own (`fr-FR`), not the one the negotiated interface language implies.
  const detectedRegion = regionOfTag(detected.formatLocale ?? detected.locale);
  const [language, setLanguage] = useState<string>(detectedLanguage);
  const [region, setRegion] = useState<string | null>(detectedRegion);
  const [zone, setZone] = useState(detectedZone);
  const [automatic, setAutomatic] = useState(props.demoQuery === undefined);
  const draftLocale = localeOf(language, region);
  return (
    <LocaleProvider locale={draftLocale}>
      <FormatProvider locale={draftLocale} timeZone={zone}>
        <StepView
          {...props}
          detectedLanguage={detectedLanguage}
          detectedRegion={detectedRegion}
          detectedZone={detectedZone}
          language={language}
          setLanguage={setLanguage}
          region={region}
          setRegion={setRegion}
          zone={zone}
          setZone={setZone}
          automatic={automatic}
          setAutomatic={setAutomatic}
          variant={variant}
        />
      </FormatProvider>
    </LocaleProvider>
  );
}

interface StepViewProps extends LanguageStepProps {
  detectedLanguage: string;
  detectedRegion: string | null;
  detectedZone: string;
  language: string;
  setLanguage: (language: string) => void;
  region: string | null;
  setRegion: (region: string | null) => void;
  zone: string;
  setZone: (zone: string) => void;
  automatic: boolean;
  setAutomatic: (automatic: boolean) => void;
}

const BAR_COUNT = OWNER_STEP.total;

function StepView({
  variant,
  person,
  context,
  onConfirm,
  saving,
  error,
  now: fixedNow,
  detectedLanguage,
  detectedRegion,
  detectedZone,
  language,
  setLanguage,
  region,
  setRegion,
  zone,
  setZone,
  automatic,
  setAutomatic,
  demoQuery,
}: StepViewProps) {
  const m = useMessages();
  const ids = useId();
  const now = useNow(fixedNow);
  const title = useFocusOnMount<HTMLHeadingElement>();
  const client = variant === "client";
  const owner = variant === "owner";
  const draftLocale = localeOf(language, region);
  const regions = useMemo(() => {
    const codes = new Set(Object.keys(REGION_CURRENCIES));
    if (detectedRegion) codes.add(detectedRegion);
    if (region) codes.add(region);
    const names = new Intl.DisplayNames(draftLocale, { type: "region", fallback: "code" });
    return [...codes]
      .map((code) => ({ code, name: names.of(code) ?? code }))
      .sort((a, b) => a.name.localeCompare(b.name, draftLocale));
  }, [detectedRegion, region, draftLocale]);

  const example = formatExample(language, region);
  const exampleText =
    example.amount === undefined
      ? example.date
      : m["web.langStep.dateAndAmount"]({ date: example.date, amount: example.amount });

  const confirm = () => {
    if (saving) return;
    onConfirm(
      client
        ? {
            locale: localeOf(language, detectedRegion),
            timeZone: zone,
            timeZoneAutomatic: automatic,
          }
        : {
            locale: draftLocale,
            timeZone: zone,
            timeZoneAutomatic: automatic,
            ...(region ? { formatRegion: region } : {}),
          },
    );
  };

  const languageLabel = client
    ? m["web.langStep.languageLabelClient"]()
    : m["web.langStep.languageLabel"]();
  const languageHelp = client
    ? m["web.langStep.languageHelpClient"]()
    : m["web.langStep.languageHelp"]();
  const bars = Array.from({ length: BAR_COUNT }, (_, index) => index);
  const greeting = firstNameOf(person.name, person.email);

  return (
    <SignInFrame person={personOf(person)} footer={client ? "legal" : true}>
      <section className="signin-card langstep-card" aria-labelledby={`${ids}-title`}>
        <header className="langstep-head">
          {owner ? (
            <div className="langstep-bars" aria-hidden="true">
              {bars.map((bar) => (
                <span
                  key={bar}
                  className={
                    bar < OWNER_STEP.step - 1
                      ? "langstep-bar langstep-bar--done"
                      : bar === OWNER_STEP.step - 1
                        ? "langstep-bar langstep-bar--now"
                        : "langstep-bar"
                  }
                />
              ))}
            </div>
          ) : (
            <span
              className="langstep-avatar ko-shell-avatar"
              data-tone={avatarToneOf(personOf(person).name)}
              aria-hidden="true"
            >
              {personOf(person).initials}
            </span>
          )}
          <span className="langstep-context">
            {owner
              ? m["web.langStep.progress"]({ step: OWNER_STEP.step, total: OWNER_STEP.total })
              : context}
          </span>
          <h1 className="langstep-title" id={`${ids}-title`} ref={title} tabIndex={-1}>
            {owner
              ? m["web.langStep.title"]()
              : m["web.langStep.greeting"]({ firstName: greeting })}
          </h1>
          <p className="langstep-lead">
            {owner ? m["web.langStep.lead"]() : m["web.langStep.leadShort"]()}
          </p>
        </header>
        <form
          className="langstep-form"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            confirm();
          }}
        >
          <Field id={`${ids}-language`} label={languageLabel} help={languageHelp}>
            <div className="langstep-select">
              <select
                id={`${ids}-language`}
                value={language}
                aria-describedby={`${ids}-language-help ${
                  language === detectedLanguage ? `${ids}-tag` : ""
                }`.trim()}
                onChange={(event) => setLanguage(event.target.value)}
              >
                {LOCALES.map((code) => (
                  <option key={code} value={code} lang={code}>
                    {nativeName(code)}
                  </option>
                ))}
              </select>
              <span className="langstep-control" aria-hidden="true">
                <span className="langstep-control-text">{nativeName(language)}</span>
                {language === detectedLanguage ? (
                  <span className="langstep-tag" id={`${ids}-tag`}>
                    {m["web.langStep.browserTag"]()}
                  </span>
                ) : null}
                <Icon className="langstep-chevron" name="expand_more" size={20} />
              </span>
            </div>
          </Field>

          <div className="langstep-field">
            <div className="langstep-label-row">
              <span className="langstep-label" id={`${ids}-zone`}>
                {m["web.langStep.timeZoneLabel"]()}
              </span>
              <label className="langstep-switch-row">
                {m["web.langStep.automatic"]()}
                <button
                  type="button"
                  role="switch"
                  className="langstep-switch"
                  aria-checked={automatic}
                  onClick={() => {
                    if (!automatic) setZone(detectedZone);
                    setAutomatic(!automatic);
                  }}
                >
                  <span className="langstep-switch-knob" />
                </button>
              </label>
            </div>
            <TimeZonePicker
              zone={zone}
              detected={detectedZone}
              now={now}
              label={m["web.langStep.search"]()}
              labelId={`${ids}-zone`}
              initialQuery={demoQuery}
              help={
                client ? m["web.langStep.timeZoneHelpClient"]() : m["web.langStep.timeZoneHelp"]()
              }
              onPick={(entry) => {
                setZone(entry.id);
                setAutomatic(entry.id === detectedZone);
              }}
            />
          </div>

          {client ? null : (
            <div className="langstep-field">
              <label className="langstep-label" htmlFor={`${ids}-region`}>
                {m["web.langStep.regionLabel"]()}
              </label>
              <div className="langstep-select">
                <select
                  id={`${ids}-region`}
                  value={region ?? ""}
                  aria-describedby={`${ids}-example`}
                  onChange={(event) => setRegion(event.target.value || null)}
                >
                  {regions.map((entry) => (
                    <option key={entry.code} value={entry.code}>
                      {entry.name}
                    </option>
                  ))}
                </select>
                <span className="langstep-control" aria-hidden="true">
                  <span className="langstep-control-text">
                    {regions.find((entry) => entry.code === region)?.name}
                  </span>
                  <Icon className="langstep-chevron" name="expand_more" size={20} />
                </span>
              </div>
              <span className="langstep-help langstep-help--example" id={`${ids}-example`}>
                {m["web.langStep.example"]({ example: exampleText })}
              </span>
            </div>
          )}

          <p className="langstep-note">
            <Icon name="info" size={16} />
            {client ? m["web.langStep.noteClient"]() : m["web.langStep.note"]()}
          </p>
          {error ? (
            <p className="signin-error langstep-error" role="alert">
              {error}
            </p>
          ) : null}
          <div className="langstep-actions">
            <button
              type="submit"
              className="langstep-primary"
              aria-disabled={saving ? "true" : undefined}
            >
              {saving
                ? m["web.langStep.saving"]()
                : owner
                  ? m["web.langStep.continue"]()
                  : client
                    ? m["web.langStep.continueClient"]()
                    : m["web.langStep.continueMember"]()}
              <Icon
                name={saving ? "progress_activity" : "arrow_forward"}
                className={saving ? "signin-spin" : undefined}
                directional={!saving}
                size={18}
              />
            </button>
          </div>
        </form>
      </section>
    </SignInFrame>
  );
}
