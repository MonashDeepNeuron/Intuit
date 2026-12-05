// Run: npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import { clampK, zoomAt, zoomLabel } from "./view.ts";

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
