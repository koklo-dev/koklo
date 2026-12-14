import { useEffect, useState } from "react";
import type { Size } from "../state/window-state.ts";

const read = (): Size => ({ width: window.innerWidth, height: window.innerHeight });

/** The browser window's size, kept up to date: windows are clamped to it and edges measured from it. */
export function useViewport(): Size {
  const [size, setSize] = useState(read);
  useEffect(() => {
    const update = () => setSize(read());
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);
  return size;
}
