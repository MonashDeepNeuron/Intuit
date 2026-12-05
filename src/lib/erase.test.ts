// Run: node --test src/lib/erase.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Mark } from "../components/board.tsx";
import { erasedBy } from "./erase.ts";

const ink: Mark = { id: "ink", by: "you", kind: "ink", pts: [{ x: 10, y: 10 }, { x: 50, y: 10 }], s: 1 };
const picture: Mark = { id: "pic", by: "you", kind: "image", href: "", pts: [{ x: 0, y: 0 }, { x: 100, y: 100 }], s: 1 };
const tutorLine: Mark = { id: "t", by: "tutor", kind: "line", pts: [{ x: 50, y: 60 }, { x: 90, y: 60 }], text: "", delay: 0, s: 1 };

test("the eraser removes writing near the pointer", () => {
  assert.deepEqual(erasedBy([ink], { x: 12, y: 14 }, 14), ["ink"]);
});

test("the eraser leaves writing out of reach", () => {
  assert.deepEqual(erasedBy([ink], { x: 12, y: 40 }, 14), []);
});

test("the eraser never removes a picture, even inside it", () => {
  assert.deepEqual(erasedBy([picture, ink], { x: 12, y: 12 }, 14), ["ink"]);
  assert.deepEqual(erasedBy([picture], { x: 50, y: 50 }, 14), []);
});

test("the eraser removes tutor marks", () => {
  assert.deepEqual(erasedBy([tutorLine], { x: 90, y: 62 }, 14), ["t"]);
});

const words: Mark = { id: "w", by: "you", kind: "text", pts: [{ x: 100, y: 100 }], text: "hypotenuse", s: 1 };

test("the eraser removes typed text anywhere across its width", () => {
  // font size 22, so "hypotenuse" spans about 0.6 * 22 * 10 = 132 wide and 22 tall from its top-left
  assert.deepEqual(erasedBy([words], { x: 200, y: 110 }, 4), ["w"]);
});

test("the eraser leaves typed text when it passes beside it", () => {
  assert.deepEqual(erasedBy([words], { x: 200, y: 140 }, 4), []);
});
