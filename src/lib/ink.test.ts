import assert from "node:assert/strict";
import { test } from "node:test";
import { inkPath } from "./ink.ts";

test("ink outlines keep the original zoom scaling and respond to pen pressure", () => {
  const points = [{ x: 10, y: 10, p: 0 }, { x: 15, y: 12, p: 0.2 }, { x: 20, y: 15, p: 0.9 }, { x: 26, y: 18, p: 0.6 }];
  const projected = points.map(({ x, y, p }) => ({ x: x * 2, y: y * 2, p }));
  const normal = inkPath(points, 1);
  const zoomed = inkPath(projected, 2);
  assert.match(normal, /^M.*Z$/);
  assert.deepEqual(zoomed.match(/-?[\d.]+(?:e[+-]?\d+)?/gi)?.map(Number), normal.match(/-?[\d.]+(?:e[+-]?\d+)?/gi)?.map((value) => Number(value) * 2));
  assert.notEqual(normal, inkPath(points.map((point) => ({ ...point, p: 0.5 })), 1));
});

test("an initial pen sample produces a valid ink preview before any move arrives", () => {
  const initial = { x: 87, y: 63, p: 0.32 };
  assert.match(inkPath([initial], 1 / 2.2), /^M-?[\d.]+,-?[\d.]+ .*Z$/);
  assert.deepEqual(initial, { x: 87, y: 63, p: 0.32 });
});
