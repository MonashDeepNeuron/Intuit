// Run: node --test src/lib/geometry.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { type Box, angleTo, corners, hitImage, resizeFromCorner, turn90 } from "./geometry.ts";

const box: Box = { x0: 0, y0: 0, x1: 200, y1: 100 }; // 2:1
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, `${a} ≈ ${b}`);
const nearPt = (a: { x: number; y: number }, b: { x: number; y: number }) => (near(a.x, b.x), near(a.y, b.y));

test("a point inside an unrotated picture hits it, one outside doesn't", () => {
  assert.equal(hitImage(box, 0, { x: 100, y: 50 }), true);
  assert.equal(hitImage(box, 0, { x: 210, y: 50 }), false);
});

test("hits follow the rotation: the old corner is outside after 45 degrees", () => {
  assert.equal(hitImage(box, 45, { x: 100, y: 50 }), true);
  assert.equal(hitImage(box, 45, { x: 195, y: 5 }), false);
});

test("resizing from the bottom-right keeps the top-left still and the shape", () => {
  const b = resizeFromCorner(box, 0, 2, { x: 400, y: 120 });
  nearPt(corners(b, 0)[0], { x: 0, y: 0 });
  near((b.x1 - b.x0) / (b.y1 - b.y0), 2);
  near(b.x1 - b.x0, 400);
});

test("resizing a picture turned 90 degrees keeps the opposite corner still on the page", () => {
  const before = corners(box, 90)[0]; // top-left corner as it sits on the page
  const dragTo = corners(box, 90)[2]; // drag the bottom-right handle a little further out
  const b = resizeFromCorner(box, 90, 2, { x: dragTo.x - 30, y: dragTo.y + 60 });
  nearPt(corners(b, 90)[0], before);
  near((b.x1 - b.x0) / (b.y1 - b.y0), 2);
});

test("a picture can't be shrunk below 16 on its short side", () => {
  const b = resizeFromCorner(box, 0, 2, { x: 1, y: 1 });
  near(b.y1 - b.y0, 16);
  near(b.x1 - b.x0, 32);
});

test("angles are measured clockwise from straight up", () => {
  const c = { x: 0, y: 0 };
  near(angleTo(c, { x: 0, y: -10 }), 0);
  near(angleTo(c, { x: 10, y: 0 }), 90);
  near(angleTo(c, { x: 0, y: 10 }), 180);
  near(angleTo(c, { x: -10, y: 0 }), 270);
});

test("turning 90 degrees wraps at a full turn", () => {
  assert.equal(turn90(0), 90);
  assert.equal(turn90(270), 0);
});
