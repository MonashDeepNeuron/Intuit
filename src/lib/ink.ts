import { getStroke } from "perfect-freehand";
import type { Pt } from "./marks.ts";

const avg = (a: number, b: number) => (a + b) / 2;

function outlinePath(points: number[][]) {
  if (points.length < 4) return "";
  let [a, b] = points;
  const c = points[2];
  let d = `M${a[0]},${a[1]} Q${b[0]},${b[1]} ${avg(b[0], c[0])},${avg(b[1], c[1])} T`;
  for (let i = 2; i < points.length - 1; i++) {
    a = points[i];
    b = points[i + 1];
    d += `${avg(a[0], b[0])},${avg(a[1], b[1])} `;
  }
  return d + "Z";
}

// Perfect Freehand has fixed internal distances. Build the outline in screen pixels and scale it back.
export function inkPath(points: readonly Pt[], scale: number): string {
  const pressure = points.some((p) => p.p !== undefined && p.p !== 0.5);
  const outline = getStroke(
    points.map((p) => [p.x / scale, p.y / scale, p.p ?? 0.5]),
    { size: 3.4, thinning: 0.55, smoothing: 0.5, streamline: 0.45, simulatePressure: !pressure },
  );
  return outlinePath(outline.map(([x, y]) => [x * scale, y * scale]));
}

export const highlightPoints = (points: readonly Pt[]) => points.map((p) => `${p.x},${p.y}`).join(" ");
export const HIGHLIGHT_WIDTH = 18;
