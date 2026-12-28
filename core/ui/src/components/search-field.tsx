import { type ChangeEvent, type KeyboardEvent, useEffect, useId, useRef } from "react";
import { cx } from "../class-names.ts";
import { Icon } from "./icon.tsx";

export interface SearchFieldProps {
  value: string;
  onChange: (value: string) => void;
  /** Accessible label of the field, such as "Rechercher une fonctionnalité". */
  label: string;
  placeholder?: string;
  /** Accessible name of the clear button, such as "Effacer la recherche". */
  clearLabel: string;
  /** Key that focuses the field from anywhere on the page; "/" by default, null to turn it off. */
  shortcut?: string | null;
  /** The field takes the focus when it appears: the list under it was swapped while the person was typing. */
  focusOnMount?: boolean;
  className?: string;
}

function isEditable(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

/** The shared search at the top right of a list. "/" jumps to it, Escape clears it. */
export function SearchField({
  value,
  onChange,
  label,
  placeholder,
  clearLabel,
  shortcut = "/",
  focusOnMount = false,
  className,
}: SearchFieldProps) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: only when the field appears.
  useEffect(() => {
    if (focusOnMount) input.current?.focus();
  }, []);

  useEffect(() => {
    if (!shortcut) return;
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== shortcut || event.metaKey || event.ctrlKey || event.altKey) return;
      if (isEditable(event.target)) return;
      event.preventDefault();
      input.current?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [shortcut]);

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape" && value) {
      event.preventDefault();
      onChange("");
    }
  };

  return (
    <search aria-label={label} className={cx("ko-search", className)}>
      <Icon name="search" className="ko-search__icon" />
      <label htmlFor={id} className="ko-visually-hidden">
        {label}
      </label>
      <input
        ref={input}
        id={id}
        type="search"
        value={value}
        placeholder={placeholder}
        aria-keyshortcuts={shortcut ?? undefined}
        onChange={(event: ChangeEvent<HTMLInputElement>) => onChange(event.target.value)}
        onKeyDown={onKeyDown}
      />
      {value ? (
        <button
          type="button"
          className="ko-search__clear"
          aria-label={clearLabel}
          onClick={() => {
            onChange("");
            input.current?.focus();
          }}
        >
          <Icon name="close" size={16} />
        </button>
      ) : shortcut ? (
        <kbd className="ko-search__shortcut">{shortcut}</kbd>
      ) : null}
    </search>
  );
}
