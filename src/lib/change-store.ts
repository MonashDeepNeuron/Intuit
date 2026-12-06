import type { Change } from "./changes";

// The latest unseen change on each page, held by the server until the student asks a question there.
// globalThis, because Next can load each route in its own bundle, which would give each route its own copy of a module variable.
// shortcut: one store for the whole server, so two open tabs share it; key it by session before real users.
// Bounded: cleared changes are dropped, and past MAX_PAGES the least recently set page goes.
export const MAX_PAGES = 500;
const store = globalThis as { changes?: Map<string, Change> };
const changes = () => (store.changes ??= new Map());
export const getChange = (pageId: string) => changes().get(pageId) ?? null;
export const storedPages = () => changes().size;
export const setChange = (pageId: string, c: Change | null) => {
  const map = changes();
  map.delete(pageId); // re-inserting moves it to the newest end
  if (c) map.set(pageId, c);
  while (map.size > MAX_PAGES) map.delete(map.keys().next().value!);
};
