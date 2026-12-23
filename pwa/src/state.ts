// Shared app state (current store, navigation).
import type { Store } from "./store";

// one object for the whole page, also when a module is loaded later as its own script (labs.js)
const g = globalThis as unknown as { __chemeditApp?: typeof shape };
const shape = {
  store: null as unknown as Store,
  /** re-render the current view after the store changes */
  refresh: () => {},
  go: (_route: string) => {},
  /** two-way sync of browser storage with the chosen folder (set up in main.ts) */
  sync: async () => {},
  /** open the "Report a problem" window */
  report: () => {},
};
export const app = (g.__chemeditApp ??= shape);
