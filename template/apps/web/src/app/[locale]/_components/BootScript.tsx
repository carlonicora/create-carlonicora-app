"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

/**
 * An inline script that must run from the server HTML before the first paint
 * (the root font size, the page-loading class listeners in the root layout).
 *
 * The browser runs it while parsing the server HTML; React only hydrates the
 * existing tag. When React instead CREATES the tree on the client — the root
 * re-rendered after an error (e.g. a failed page) or after a hydration mismatch —
 * a client-created <script> never executes, and React warns "Encountered a script
 * tag while rendering React component".
 *
 * So the tag is rendered only where it can matter: on the server and while
 * hydrating (the server snapshot is used then, so the hydrated markup matches).
 * On a client-only render it renders nothing — which is exactly what the
 * client-created tag did before (nothing), minus the warning. next/script with
 * strategy="beforeInteractive" is not an equivalent: for inline code it defers
 * execution to Next's runtime (after first paint), and still renders a <script>.
 */
export function useIsServerOrHydrating() {
  return useSyncExternalStore(
    subscribe,
    () => false,
    () => true,
  );
}

export function BootScript({ html }: { html: string }) {
  const isServerOrHydrating = useIsServerOrHydrating();
  if (!isServerOrHydrating) return null;
  return <script dangerouslySetInnerHTML={{ __html: html }} />;
}
