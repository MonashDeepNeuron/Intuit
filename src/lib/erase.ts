// What the eraser touches. It rubs out writing, highlights, text and tutor marks, a whole item at a
// time, and never pictures: those are deleted with the Select tool or Clear page.
import type { Mark, Pt } from "@/lib/marks";

// Font size of a text mark in world units: the student's typing is 22px on screen, the tutor's labels 24px.
export const textSize = (m: Mark) => (m.by === "you" ? 22 : 24) * m.s;

// Text is erased anywhere in its box (from the top-left point, about 0.6 em per character), not only at the point.
function hitText(m: Mark & { text: string }, p: Pt, radius: number) {
  const size = textSize(m);
  const { x, y } = m.pts[0];
  const w = 0.6 * size * m.text.length;
  return p.x > x - radius && p.x < x + w + radius && p.y > y - radius && p.y < y + size + radius;
}

// A node's handwriting is one item: touching any of its strokes erases all of them.
export function erasedBy(marks: Mark[], p: Pt, radius: number): string[] {
  const hit = marks.filter((m) => {
    if (m.kind === "image") return false;
    if (m.kind === "text") return hitText(m, p, radius);
    return m.pts.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < radius);
  });
  const nodes = new Set(hit.map((m) => (m.kind === "ink" ? m.node : undefined)).filter(Boolean));
  return marks.filter((m) => hit.includes(m) || (m.kind === "ink" && m.node && nodes.has(m.node))).map((m) => m.id);
}
