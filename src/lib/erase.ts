// What the eraser touches. It rubs out writing, highlights, text and tutor marks, a whole item at a
// time, and never pictures: those are deleted with the Select tool or Clear page.
import type { Mark, Pt } from "@/components/board";

export function erasedBy(marks: Mark[], p: Pt, radius: number): string[] {
  return marks.filter((m) => m.kind !== "image" && m.pts.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < radius)).map((m) => m.id);
}
