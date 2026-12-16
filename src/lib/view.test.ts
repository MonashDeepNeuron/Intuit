// Run: npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import { clampK, wheelAction, zoomAt, zoomLabel } from "./view.ts";

test("zoomAt keeps the world point under the pointer in place", () => {
  const v = { x: 30, y: -20, k: 1.5 };
  const [sx, sy] = [200, 120];
  const before = { x: (sx - v.x) / v.k, y: (sy - v.y) / v.k };
  const w = zoomAt(v, 4, sx, sy);
  assert.equal(w.k, 4);
  assert.ok(Math.abs((sx - w.x) / w.k - before.x) < 1e-9);
  assert.ok(Math.abs((sy - w.y) / w.k - before.y) < 1e-9);
});

test("clampK keeps zoom within a million-fold range", () => {
  assert.equal(clampK(1e9), 1e3);
  assert.equal(clampK(0), 1e-3);
  assert.equal(clampK(2), 2);
});

test("zoomLabel shows whole percents, and two figures when tiny", () => {
  assert.equal(zoomLabel(1), "100%");
  assert.equal(zoomLabel(0.05), "5.0%");
});

const wheel = (o: Partial<{ deltaX: number; deltaY: number; deltaMode: number; ctrlKey: boolean; wheelDeltaY: number }>) => ({
  deltaX: 0, deltaY: 0, deltaMode: 0, ctrlKey: false, ...o,
});

test("wheelAction: a trackpad pinch zooms, a two-finger drag pans", () => {
  assert.equal(wheelAction(wheel({ deltaY: -3.5, ctrlKey: true }), false), "zoom");
  assert.equal(wheelAction(wheel({ deltaX: 12, deltaY: 0 }), false), "pan"); // sideways: only a trackpad
  assert.equal(wheelAction(wheel({ deltaY: 7, wheelDeltaY: -21 }), false), "pan"); // Chrome and Safari trackpads report 3×
});

test("wheelAction: a mouse wheel zooms", () => {
  assert.equal(wheelAction(wheel({ deltaY: 100, wheelDeltaY: -120 }), false), "zoom");
  assert.equal(wheelAction(wheel({ deltaY: 3, deltaMode: 1 }), false), "zoom"); // Firefox counts lines
  assert.equal(wheelAction(wheel({ deltaY: 100 }), false), "zoom"); // nothing says trackpad
});

test("wheelAction: a drag keeps panning to its end, even when one event looks like a wheel", () => {
  assert.equal(wheelAction(wheel({ deltaY: 100 }), true), "pan");
  assert.equal(wheelAction(wheel({ deltaY: -2, ctrlKey: true }), true), "zoom"); // a pinch is still a pinch
});
