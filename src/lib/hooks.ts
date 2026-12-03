"use client";
import * as React from "react";

/**
 * State that re-initialises whenever `key` changes — e.g. a dialog form that resets each time it opens
 * for a different record. Uses React's "adjust state while rendering" pattern instead of an effect,
 * so there is no extra render with stale values.
 */
export function useResettableState<T>(key: unknown, init: () => T) {
  const [state, setState] = React.useState<T>(init);
  const [prevKey, setPrevKey] = React.useState(key);
  if (!Object.is(key, prevKey)) {
    setPrevKey(key);
    setState(init());
  }
  return [state, setState] as const;
}

/** Trigger a browser download for a same-origin URL without navigating away. */
export function downloadUrl(url: string) {
  const a = document.createElement("a");
  a.href = url;
  a.rel = "noopener";
  a.download = "";
  document.body.appendChild(a);
  a.click();
  a.remove();
}
