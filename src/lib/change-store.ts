import type { Change } from "./changes";

// The latest unseen change, held by the server until the student asks a question.
// globalThis, because Next can load each route in its own bundle, which would give each route its own copy of a module variable.
// shortcut: one slot for the whole server, so two open tabs share it; key it by session before real users.
const store = globalThis as { latestChange?: Change | null };
export const getChange = () => store.latestChange ?? null;
export const setChange = (c: Change | null) => {
  store.latestChange = c;
};
