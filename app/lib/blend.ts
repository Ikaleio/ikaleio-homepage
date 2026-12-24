import { flushSync } from "react-dom";

/** Makes a change to the page and lets the old look fade into the new one. */
export function blend(change: () => void) {
  const isStill = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (isStill || !document.startViewTransition) {
    change();
    return;
  }
  document.startViewTransition(() => flushSync(change));
}
