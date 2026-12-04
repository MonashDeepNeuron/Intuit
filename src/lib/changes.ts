import type { Mark } from "@/components/board";

type Stroke = { id: string; pts: [number, number][] };
// Student strokes added or erased since the tutor last looked, in world coordinates.
export type Change = { added: Stroke[]; erased: Stroke[] };

// The student's strokes the tutor has seen, by id. Tutor ink is left out so its own drawing never counts as a change.
export const studentMarks = (marks: Mark[]) => new Map(marks.filter((m) => m.by === "you").map((m) => [m.id, m]));

const stroke = (m: Mark): Stroke => ({ id: m.id, pts: m.pts.map((p) => [p.x, p.y]) });

// Stroke ids never change, so comparing ids is an exact, free change check: no pixel diff needed on a digital canvas.
export function diffStrokes(seen: Map<string, Mark>, marks: Mark[]): Change | null {
  const now = studentMarks(marks);
  const added = [...now.values()].filter((m) => !seen.has(m.id)).map(stroke);
  const erased = [...seen.values()].filter((m) => !now.has(m.id)).map(stroke);
  return added.length || erased.length ? { added, erased } : null;
}

// Maps world points into the page image's pixels (image = world * k + [x, y]) and thins them,
// because the model only needs the shape: raw pointer events put a point every pixel or two.
const MIN_GAP_PX = 6;
export function changeForModel(c: Change, { k, x, y }: { k: number; x: number; y: number }) {
  const page = (s: Stroke) => {
    const pts: [number, number][] = [];
    for (const [wx, wy] of s.pts) {
      const p: [number, number] = [Math.round(wx * k + x), Math.round(wy * k + y)];
      const last = pts.at(-1);
      if (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) >= MIN_GAP_PX) pts.push(p);
    }
    const [ex, ey] = s.pts.at(-1)!;
    const end: [number, number] = [Math.round(ex * k + x), Math.round(ey * k + y)];
    if (pts.at(-1)!.join() !== end.join()) pts.push(end); // keep where the stroke ends, e.g. an arrow tip
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    return { box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], pts };
  };
  return {
    added: c.added.map(page),
    // Erased ink is no longer in the image, so its box is all the model can use.
    erased: c.erased.map((s) => page(s).box),
  };
}
