// Shared app state (current store, navigation).
import type { Store } from "./store";

export const app = {
  store: null as unknown as Store,
  /** re-render the current view after the store changes */
  refresh: () => {},
  go: (_route: string) => {},
  /** two-way sync of browser storage with the chosen folder (set up in main.ts) */
  sync: async () => {},
};
