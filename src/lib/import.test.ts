// Run: npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import { placePictures, stack } from "./import.ts";

const pictures = [
  { href: "a", w: 100, h: 50 },
  { href: "b", w: 100, h: 100 },
];

test("dropped pictures are 40% of the visible width, centred on the drop point and stacked", () => {
  const area = { x0: 0, y0: 0, x1: 1000, y1: 800 };
  const [a, b] = placePictures(pictures, { x: 500, y: 300 }, area);
  assert.deepEqual(a.pts, [{ x: 300, y: 300 }, { x: 700, y: 500 }]); // 400 wide, so 200 tall
  assert.deepEqual(b.pts, [{ x: 300, y: 520 }, { x: 700, y: 920 }]); // 400 / 20 = 20 gap
});

test("placement follows the zoom: a wider visible area makes bigger pictures", () => {
  const [a] = placePictures(pictures.slice(0, 1), { x: 0, y: 0 }, { x0: -1000, y0: 0, x1: 1000, y1: 1 });
  assert.deepEqual(a.pts, [{ x: -400, y: 0 }, { x: 400, y: 400 }]);
});

test("stack lays pictures top to bottom at one width with a gap of a twentieth", () => {
  assert.deepEqual(stack(pictures, 10, 20, 200), [
    { x0: 10, y0: 20, x1: 210, y1: 120 },
    { x0: 10, y0: 130, x1: 210, y1: 330 },
  ]);
});
