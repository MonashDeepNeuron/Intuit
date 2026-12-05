// A page of the canvas: its marks, its own undo history, its conversation with the tutor, and the
// student strokes the tutor has already seen. Stage 3 adds node pages; each keeps all of this separately.
import type { Mark } from "@/components/board";

export type Turn = { role: "user" | "assistant"; content: string };
export type Page = { id: string; marks: Mark[]; past: Mark[][]; turns: Turn[]; seen: Map<string, Mark> };

export const UNDO_LIMIT = 50;

export const newPage = (id: string = crypto.randomUUID()): Page => ({ id, marks: [], past: [], turns: [], seen: new Map() });

export const withMarks = (p: Page, marks: Mark[]): Page => ({ ...p, marks, past: [...p.past, p.marks].slice(-UNDO_LIMIT) });

export const undo = (p: Page): Page => (p.past.length ? { ...p, marks: p.past.at(-1)!, past: p.past.slice(0, -1) } : p);
