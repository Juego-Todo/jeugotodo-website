"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

/**
 * False during server render and hydration, true afterwards. Use it to delay
 * UI that depends on browser storage (cart, drafts) so the first client render
 * matches the server HTML and React doesn't throw hydration errors.
 */
export function useHydrated() {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}
