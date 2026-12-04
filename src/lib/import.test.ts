// Run: npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import { placePictures } from "./import.ts";

test("pictures are centred at half the visible width and stacked with a gap", () => {
  const area = { x0: 0, y0: 0, x1: 400, y1: 1000 };
  const [a, b] = placePictures(
    [
      { href: "a", w: 100, h: 50 }, // shown 200 wide, so 100 tall
      { href: "b", w: 100, h: 100 },
    ],
    area,
  );
  assert.deepEqual(a.pts, [{ x: 100, y: 100 }, { x: 300, y: 200 }]);
  assert.deepEqual(b.pts, [{ x: 100, y: 210 }, { x: 300, y: 410 }]); // 200 / 20 = 10 gap
});
