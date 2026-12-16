// When a page's notes need writing: it has something on it and none yet, or its marks or conversation have
// changed since they were written (a page cleared since still needs its old notes replaced). Marks and turns are replaced, never changed in place, so comparing
// the arrays themselves is exact.
import type { Page } from "./pages.ts";

export const writtenFrom = (p: Page): NonNullable<Page["notesFor"]> => ({ marks: p.marks, turns: p.turns });

export const notesStale = (p: Page): boolean =>
  p.notesFor ? p.notesFor.marks !== p.marks || p.notesFor.turns !== p.turns : p.marks.length > 0 || p.turns.length > 0;
