import type { AppWindowProps } from "@koklo/shell";
import { useEffect, useRef, useState } from "react";
import { readAddress, withAddress } from "./address.ts";

/** Time to wait after the last key before searching. */
const DEBOUNCE = 200;

/**
 * The words in the search field, and the window's address that follows them once the typing pauses: entering a search
 * adds a history entry, what is typed next takes its place. An address changed elsewhere (the back button) fills the
 * field again.
 */
export function useSearchField(path: string, navigate: AppWindowProps["navigate"]) {
  const address = readAddress(path);
  const [field, setField] = useState({
    typed: address.query,
    from: address.query,
    sent: address.query,
  });
  if (address.query !== field.from) {
    setField({
      // What this field wrote keeps what is typed, spaces included.
      typed: address.query === field.sent ? field.typed : address.query,
      from: address.query,
      sent: address.query,
    });
  }
  // The field moves from one view to another as the search starts and ends: it keeps the focus.
  const focus = useRef(false);
  const write = useRef((_: string) => {});
  write.current = (query: string) => {
    setField((current) => ({ ...current, sent: query }));
    navigate(withAddress(path.split("?")[0] ?? "/", { ...address, query, found: 1 }), {
      replace: address.query !== "",
    });
  };
  const words = field.typed.trim();
  // biome-ignore lint/correctness/useExhaustiveDependencies: written when the words change, to the route shown then.
  useEffect(() => {
    if (words === "" || words === address.query) return;
    const timer = setTimeout(() => write.current(words), DEBOUNCE);
    return () => clearTimeout(timer);
  }, [words, path]);
  return {
    /** Another page of the window is opened: the search is left behind. */
    leave() {
      focus.current = false;
      setField((current) => ({ ...current, typed: "", sent: "" }));
    },
    props: {
      value: field.typed,
      focusOnMount: focus.current,
      onChange(typed: string) {
        focus.current = true;
        setField((current) => ({ ...current, typed }));
        // Cleared: back to where the person was at once.
        if (typed.trim() === "" && address.query !== "") write.current("");
      },
    },
  };
}
