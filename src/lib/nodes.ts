// Nodes: handwriting that links to its own page. The strokes carry the node's id, which is also the id of
// its page. Pages are never deleted: a node lives while its strokes are on its parent page (and the parent
// lives), so erasing hides the page and undo brings it back whole.
import { type Mark, type Pt, bounds } from "./marks.ts";
import type { Page } from "./pages.ts";

export const ROOT = "main";

// Even-odd ray casting: is the point inside the closed loop?
export function inLoop(p: Pt, loop: Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) {
    const a = loop[i];
    const b = loop[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

// The student's pen strokes wholly inside the loop that aren't part of a node yet.
export const loopStrokes = (marks: Mark[], loop: Pt[]): string[] =>
  marks.filter((m) => m.by === "you" && m.kind === "ink" && !m.node && m.pts.every((p) => inLoop(p, loop))).map((m) => m.id);

export const withNode = (marks: Mark[], ids: string[], node: string): Mark[] =>
  marks.map((m) => (m.kind === "ink" && ids.includes(m.id) ? { ...m, node } : m));

// The area a node takes on the page: its handwriting's box, padded. Tapping anywhere in it opens the node (also
// inside an "o" or between letters), and the hover shade fills it.
export function nodeBox(strokes: Mark[], pad: number) {
  const b = bounds(strokes.flatMap((m) => m.pts));
  return { x0: b.x0 - pad, y0: b.y0 - pad, x1: b.x1 + pad, y1: b.y1 + pad };
}

// The node under the point (the most recently written one when boxes overlap), or null.
export function nodeAt(marks: Mark[], p: Pt, pad: number): string | null {
  const seen = new Set<string>();
  for (let i = marks.length - 1; i >= 0; i--) {
    const m = marks[i];
    if (m.kind !== "ink" || !m.node || seen.has(m.node)) continue;
    seen.add(m.node);
    const b = nodeBox(nodeStrokes(marks, m.node), pad);
    if (p.x >= b.x0 && p.x <= b.x1 && p.y >= b.y0 && p.y <= b.y1) return m.node;
  }
  return null;
}

export const nodeStrokes = (marks: Mark[], node: string) => marks.filter((m) => m.kind === "ink" && m.node === node);

export function alive(pages: Record<string, Page>, id: string): boolean {
  const page = pages[id];
  if (!page) return false;
  if (!page.parent) return true;
  const parent = pages[page.parent];
  return !!parent && parent.marks.some((m) => m.kind === "ink" && m.node === id) && alive(pages, page.parent);
}

// Page ids from the root down to this page.
export function path(pages: Record<string, Page>, id: string): string[] {
  const out: string[] = [];
  for (let p: Page | undefined = pages[id]; p; p = p.parent ? pages[p.parent] : undefined) out.unshift(p.id);
  return out;
}
