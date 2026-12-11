import type { Change } from "./changes";
import { BoundedStore } from "./bounded-store.ts";

// The latest unseen change on each page, held by the server until the student asks a question there.
// Kept per session (see session.ts), so one browser can't read or overwrite another's, and bounded by bytes.
// globalThis, because Next can load each route in its own bundle, which would give each route its own copy of a module variable.
export const CHANGE_LIMITS = {
  maxEntryBytes: 2_000_000, // the /api/changes body limit
  maxSessionBytes: 8_000_000,
  maxBytes: 64_000_000,
  maxEntries: 20_000,
};
const store = globalThis as { changeStore?: BoundedStore<Change> };
const changes = () => (store.changeStore ??= new BoundedStore<Change>(CHANGE_LIMITS, (c) => JSON.stringify(c).length));
export const getChange = (session: string, pageId: string) => changes().get(session, pageId);
export const setChange = (session: string, pageId: string, c: Change | null) => changes().set(session, pageId, c);
export const changeStats = () => changes().stats();
