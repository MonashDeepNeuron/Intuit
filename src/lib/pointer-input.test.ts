import assert from "node:assert/strict";
import { test } from "node:test";
import { penContactAction, pointerSamples } from "./pointer-input.ts";

const rect = { left: 100, top: 200 };
const view = { x: 10, y: -6, k: 2 };

test("projects all coalesced pen samples in order and reads their pressure once per event", () => {
  let reads = 0;
  const event = {
    pointerType: "pen",
    clientX: 114,
    clientY: 194,
    pressure: 0.9,
    getCoalescedEvents() {
      reads++;
      return [
        { clientX: 110, clientY: 194, pressure: 0 },
        { clientX: 112, clientY: 196, pressure: 0.37 },
        { clientX: 114, clientY: 194, pressure: 0.9 },
      ];
    },
  };
  assert.deepEqual(pointerSamples(event, rect, view), [
    { x: 0, y: 0, p: 0 },
    { x: 1, y: 1, p: 0.37 },
    { x: 2, y: 0, p: 0.9 },
  ]);
  assert.equal(reads, 1);
});

test("uses the dispatched sample when coalescing is unavailable or returns an empty list", () => {
  const pen = { pointerType: "pen", clientX: 110, clientY: 194, pressure: 0.75 };
  assert.deepEqual(pointerSamples(pen, rect, view), [{ x: 0, y: 0, p: 0.75 }]);
  assert.deepEqual(pointerSamples({ ...pen, getCoalescedEvents: () => [] }, rect, view), [{ x: 0, y: 0, p: 0.75 }]);
});

test("keeps simulated pressure for touch and mouse input", () => {
  for (const pointerType of ["touch", "mouse"]) {
    assert.deepEqual(pointerSamples({ pointerType, clientX: 110, clientY: 194, pressure: 0.12 }, rect, view), [{ x: 0, y: 0, p: 0.5 }]);
  }
});

test("gives a pen priority regardless of whether incidental touch came first", () => {
  const pen = { pointerType: "pen" };
  const touch = { pointerType: "touch" };
  const mouse = { pointerType: "mouse" };
  assert.equal(penContactAction("touch", [pen]), "ignore");
  assert.equal(penContactAction("pen", [touch, touch]), "take-over");
  assert.equal(penContactAction("touch", [touch]), "track");
  assert.equal(penContactAction("touch", []), "track");
  assert.equal(penContactAction("mouse", []), "track");
  assert.equal(penContactAction("pen", [mouse]), "track");
});
