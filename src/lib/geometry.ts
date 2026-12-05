// Geometry for pictures on the canvas. A picture is an unrotated box plus a rotation in degrees,
// clockwise about the box's centre. Corners are numbered 0 top-left, 1 top-right, 2 bottom-right,
// 3 bottom-left, in the picture's own (unrotated) frame.
type P = { x: number; y: number };
export type Box = { x0: number; y0: number; x1: number; y1: number };

const MIN_SIDE = 16;
const rad = (deg: number) => (deg * Math.PI) / 180;
const rotate = (v: P, deg: number): P => {
  const c = Math.cos(rad(deg));
  const s = Math.sin(rad(deg));
  return { x: v.x * c - v.y * s, y: v.x * s + v.y * c };
};
export const centre = (b: Box): P => ({ x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 });

// The four corners where they sit on the page.
export function corners(b: Box, rot: number): P[] {
  const c = centre(b);
  const local = [
    { x: b.x0, y: b.y0 },
    { x: b.x1, y: b.y0 },
    { x: b.x1, y: b.y1 },
    { x: b.x0, y: b.y1 },
  ];
  return local.map((p) => {
    const r = rotate({ x: p.x - c.x, y: p.y - c.y }, rot);
    return { x: c.x + r.x, y: c.y + r.y };
  });
}

export function hitImage(b: Box, rot: number, p: P): boolean {
  const c = centre(b);
  const q = rotate({ x: p.x - c.x, y: p.y - c.y }, -rot);
  return Math.abs(q.x) <= (b.x1 - b.x0) / 2 && Math.abs(q.y) <= (b.y1 - b.y0) / 2;
}

// Drags one corner to `to`, keeping the picture's shape and the opposite corner where it is on the page.
export function resizeFromCorner(b: Box, rot: number, corner: 0 | 1 | 2 | 3, to: P): Box {
  const fixed = corners(b, rot)[(corner + 2) % 4];
  const d = rotate({ x: to.x - fixed.x, y: to.y - fixed.y }, -rot); // the drag in the picture's own frame
  const sx = corner === 1 || corner === 2 ? 1 : -1;
  const sy = corner === 2 || corner === 3 ? 1 : -1;
  const ratio = (b.x1 - b.x0) / (b.y1 - b.y0);
  // Follow whichever side the pointer pulls further, then fit the other to the shape.
  let w = Math.max(d.x * sx, d.y * sy * ratio);
  w = Math.max(w, MIN_SIDE * Math.max(1, ratio));
  const h = w / ratio;
  const half = rotate({ x: (sx * w) / 2, y: (sy * h) / 2 }, rot);
  const c = { x: fixed.x + half.x, y: fixed.y + half.y };
  return { x0: c.x - w / 2, y0: c.y - h / 2, x1: c.x + w / 2, y1: c.y + h / 2 };
}

// Degrees clockwise from straight up, 0 to 360: the rotation that points the picture's top at `p`.
export function angleTo(c: P, p: P): number {
  const deg = (Math.atan2(p.x - c.x, c.y - p.y) * 180) / Math.PI;
  return (deg + 360) % 360;
}

export const turn90 = (rot: number) => (rot + 90) % 360;
