// How world space maps to the screen: screen = world * k + (x, y).
export type View = { x: number; y: number; k: number };

// Zoom to k while the screen point (sx, sy) stays put.
export const zoomAt = (v: View, k: number, sx: number, sy: number): View => ({
  k,
  x: sx - ((sx - v.x) * k) / v.k,
  y: sy - ((sy - v.y) * k) / v.k,
});

// A million-fold range. Past this, browser SVG precision (float32) starts to wobble.
export const clampK = (k: number) => Math.min(1e3, Math.max(1e-3, k));

export const zoomLabel = (k: number) => (k >= 0.1 ? `${Math.round(k * 100).toLocaleString()}%` : `${(k * 100).toPrecision(2)}%`);
