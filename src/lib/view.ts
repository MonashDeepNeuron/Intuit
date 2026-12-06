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

// What a wheel event means. Browsers send trackpad gestures as wheel events too: a pinch has ctrlKey, and a
// two-finger drag looks like scrolling. A drag pans; a pinch or a mouse wheel zooms. A trackpad shows itself by
// scrolling sideways, or (Chrome, Safari) by the old wheelDeltaY being exactly -3 × deltaY; a mouse notch isn't.
// panning: this event continues a drag already found to be a trackpad's, which then pans to its end.
type Wheel = { deltaX: number; deltaY: number; deltaMode: number; ctrlKey: boolean; wheelDeltaY?: number };
export function wheelAction(e: Wheel, panning: boolean): "zoom" | "pan" {
  if (e.ctrlKey) return "zoom";
  if (panning) return "pan";
  if (e.deltaMode !== 0) return "zoom"; // counted in lines or pages: a mouse
  if (e.deltaX !== 0) return "pan";
  if (e.wheelDeltaY !== undefined && e.deltaY !== 0 && e.wheelDeltaY === -3 * e.deltaY) return "pan";
  return "zoom";
}
