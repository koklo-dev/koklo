import { CommandDialog, cx, Icon } from "@koklo/ui";
import { type KeyboardEvent, useEffect, useId, useMemo, useState } from "react";
import { useShellInternals } from "../shell-context.tsx";
import { type SearchOption, searchSections } from "../state/search-results.ts";
import type { ShellAppStatus, ShellSearch, ShellSearchGroup } from "../types.ts";
import { KokloTile, ModuleTile } from "./module-tile.tsx";

/** Time to wait after the last key before asking the modules. */
export const SEARCH_DEBOUNCE = 150;

function useModuleResults(search: ShellSearch | undefined, query: string) {
  const [groups, setGroups] = useState<readonly ShellSearchGroup[]>([]);
  useEffect(() => {
    const words = query.trim();
    if (!search || words === "") {
      setGroups([]);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => {
      search(words, controller.signal)
        .then((next) => {
          if (!controller.signal.aborted) setGroups(next);
        })
        // A module that does not answer leaves its group out; the apps and Koklo stay.
        .catch(() => undefined);
    }, SEARCH_DEBOUNCE);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [search, query]);
  return groups;
}

function OptionTile({ option }: { option: SearchOption }) {
  const { m } = useShellInternals();
  if (option.kind === "koklo")
    return <KokloTile size={30} letter={m["shell.brand.mark"]()} icon="auto_awesome" />;
  const icon = (option.kind === "item" ? option.icon : null) ?? option.entry.app.icon;
  const color =
    (option.kind === "item" ? option.color : null) ??
    option.entry.app.color ??
    option.entry.module.color;
  return <ModuleTile color={color} icon={icon} size={30} iconSize={16} />;
}

export interface SearchPaletteProps {
  open: boolean;
  onOpenChange(open: boolean): void;
  search: ShellSearch | undefined;
  /** "Portail de réservation": the placeholder says where the search looks. */
  scope: string | undefined;
  /** Each app's stage line, and the project's current apps (KO-107). */
  status: Readonly<Record<string, ShellAppStatus>> | undefined;
  onAskKoklo(query: string): void;
}

/**
 * Search ⌘K (FinRecherche): apps with their stage line, then every module's results in one "In the project" group,
 * each saying where it sits, then "Ask Koklo". Arrow keys choose, Enter opens.
 */
export function SearchPalette(props: SearchPaletteProps) {
  const { m, t, catalog, layer, openApp } = useShellInternals();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const base = useId();
  const groups = useModuleResults(props.open ? props.search : undefined, query);
  const sections = useMemo(
    () =>
      searchSections({
        query,
        apps: catalog.apps.map((entry) => ({ entry, title: t(entry.app.title) })),
        groups,
        find: catalog.find,
        ...(props.status ? { status: props.status } : {}),
      }),
    [query, groups, catalog, t, props.status],
  );
  const options = sections.flatMap((section) => section.options);
  const current = Math.min(active, Math.max(0, options.length - 1));
  const optionId = (option: SearchOption) => `${base}-${option.id}`;

  useEffect(() => {
    if (!props.open) {
      setQuery("");
      setActive(0);
    }
  }, [props.open]);

  const choose = (option: SearchOption | undefined) => {
    if (!option) return;
    props.onOpenChange(false);
    if (option.kind === "koklo") props.onAskKoklo(option.query);
    else openApp(option.entry.key, option.kind === "item" ? option.path : undefined);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((current + step + options.length) % Math.max(1, options.length));
    } else if (event.key === "Enter") {
      event.preventDefault();
      choose(options[current]);
    }
  };
  const titleOf = (source: string) => {
    if (source === "apps") return m["shell.search.apps"]();
    if (source === "project") return m["shell.search.project"]();
    return m["shell.dock.koklo"]();
  };
  const activeOption = options[current];

  return (
    <CommandDialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      label={m["shell.search.label"]()}
      container={layer}
      className="ko-shell-search"
    >
      <div className="ko-shell-search__field">
        <Icon name="search" className="ko-shell-search__icon" />
        <input
          role="combobox"
          aria-label={m["shell.search.label"]()}
          aria-expanded={options.length > 0}
          aria-controls={`${base}-list`}
          aria-autocomplete="list"
          aria-activedescendant={activeOption ? optionId(activeOption) : undefined}
          className="ko-shell-search__input"
          placeholder={
            props.scope
              ? m["shell.search.placeholderIn"]({ place: props.scope })
              : m["shell.search.placeholder"]()
          }
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
        />
        <kbd className="ko-shell-search__key">{m["shell.search.escape"]()}</kbd>
      </div>
      <div
        id={`${base}-list`}
        role="listbox"
        aria-label={m["shell.search.results"]()}
        className="ko-shell-search__results"
      >
        {sections.map((section) => (
          // biome-ignore lint/a11y/useSemanticElements: a group of listbox options (ARIA combobox pattern).
          <div
            key={section.id}
            role="group"
            aria-labelledby={`${base}-${section.id}`}
            className="ko-shell-search__group"
          >
            <span id={`${base}-${section.id}`} className="ko-shell-search__group-title">
              {titleOf(section.source)}
            </span>
            {section.options.map((option) => {
              const index = options.indexOf(option);
              const selected = index === current;
              return (
                // biome-ignore lint/a11y/useKeyWithClickEvents: the keyboard goes through the combobox (arrows, Enter).
                <div
                  key={option.id}
                  id={optionId(option)}
                  role="option"
                  aria-selected={selected}
                  tabIndex={-1}
                  className={cx("ko-shell-search__option", selected && "is-active")}
                  onPointerMove={() => setActive(index)}
                  onClick={() => choose(option)}
                >
                  <OptionTile option={option} />
                  <span className="ko-shell-search__text">
                    <span className="ko-shell-search__title">
                      {option.kind === "koklo"
                        ? m["shell.search.askKoklo"]({ query: option.query })
                        : option.title}
                    </span>
                    {option.kind !== "koklo" && option.detail ? (
                      <span className="ko-shell-search__detail">{option.detail}</span>
                    ) : null}
                    {option.kind === "koklo" ? (
                      <span className="ko-shell-search__detail">
                        {m["shell.search.askKokloDetail"]()}
                      </span>
                    ) : null}
                  </span>
                  {selected ? (
                    <Icon name="keyboard_return" size={18} className="ko-shell-search__enter" />
                  ) : null}
                </div>
              );
            })}
          </div>
        ))}
      </div>
      <div className="ko-shell-search__footer">
        <span>{m["shell.search.hintMove"]()}</span>
        <span>{m["shell.search.hintOpen"]()}</span>
        <span className="ko-shell-search__spacer" />
        <span>{m["shell.search.hintKoklo"]()}</span>
      </div>
    </CommandDialog>
  );
}
