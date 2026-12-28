// A page of the canvas: its marks, its own undo history, its conversation with the tutor, the student
// strokes the tutor has already seen, and its files. Stage 3 adds node pages; each keeps all of this separately.
import { createClientUuid } from "./client-uuid.ts";
import type { Picture } from "@/lib/import";
import type { Mark } from "@/lib/marks";
import type { View } from "@/lib/view";

export type Turn = { role: "user" | "assistant"; content: string };
// An imported image or PDF in the page's Files list. marks: what the student wrote over it in the file
// window (world space of its stacked pages), with its own undo. The tutor never sees them.
export type FileItem = { id: string; name: string; pdf: boolean; pictures: Picture[]; marks: Mark[]; past: Mark[][] };
// What Claude wrote down about a page, for the tutor on other pages of the tree.
export type Notes = { title: string; line: string; summary: string };
// parent: the page the node was made on (null for the main page). notesFor: the marks and conversation the
// notes were written from, to tell when they are out of date. view: its zoom and pan, kept between visits.
export type Page = {
  id: string;
  parent: string | null;
  marks: Mark[];
  past: Mark[][];
  turns: Turn[];
  seen: Map<string, Mark>;
  files: FileItem[];
  notes: Notes | null;
  notesFor: { marks: Mark[]; turns: Turn[] } | null;
  view: View | null;
};

export const UNDO_LIMIT = 50;

export const newPage = (id: string = createClientUuid(), parent: string | null = null): Page => ({
  id,
  parent,
  marks: [],
  past: [],
  turns: [],
  seen: new Map(),
  files: [],
  notes: null,
  notesFor: null,
  view: null,
});

export const withMarks = (p: Page, marks: Mark[]): Page => ({ ...p, marks, past: [...p.past, p.marks].slice(-UNDO_LIMIT) });

export const undo = (p: Page): Page => (p.past.length ? { ...p, marks: p.past.at(-1)!, past: p.past.slice(0, -1) } : p);

export const newFile = (name: string, pdf: boolean, pictures: Picture[]): FileItem => ({ id: createClientUuid(), name, pdf, pictures, marks: [], past: [] });

export const withFiles = (p: Page, files: FileItem[]): Page => ({ ...p, files: [...p.files, ...files] });

// Changes one file, or returns the page itself when the file isn't there or nothing changed.
function withFile(p: Page, id: string, fn: (f: FileItem) => FileItem): Page {
  const i = p.files.findIndex((f) => f.id === id);
  if (i < 0) return p;
  const f = fn(p.files[i]);
  return f === p.files[i] ? p : { ...p, files: p.files.with(i, f) };
}

export const withFileMarks = (p: Page, id: string, marks: Mark[]): Page =>
  withFile(p, id, (f) => ({ ...f, marks, past: [...f.past, f.marks].slice(-UNDO_LIMIT) }));

export const undoFile = (p: Page, id: string): Page =>
  withFile(p, id, (f) => (f.past.length ? { ...f, marks: f.past.at(-1)!, past: f.past.slice(0, -1) } : f));
