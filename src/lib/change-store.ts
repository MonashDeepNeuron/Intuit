import type { Change } from "./changes";

// The latest unseen change on each page, held by the server until the student asks a question there.
// globalThis, because Next can load each route in its own bundle, which would give each route its own copy of a module variable.
// shortcut: one store for the whole server, so two open tabs share it; key it by session before real users.
const store = globalThis as { changes?: Map<string, Change | null> };
const changes = () => (store.changes ??= new Map());
export const getChange = (pageId: string) => changes().get(pageId) ?? null;
export const setChange = (pageId: string, c: Change | null) => {
  changes().set(pageId, c);
};
