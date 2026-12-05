// Run: node --test src/lib/changes.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Mark } from "../components/board.tsx";
import { changeForModel, diffStrokes, studentMarks } from "./changes.ts";

const ink = (id: string, x: number): Mark => ({ id, by: "you", kind: "ink", pts: [{ x, y: 0 }], s: 1 });
const tutor: Mark = { id: "t", by: "tutor", kind: "text", pts: [{ x: 99, y: 0 }], text: "hi", delay: 0, s: 1 };

test("nothing new means no change", () => {
  const marks = [ink("a", 1)];
  assert.equal(diffStrokes(studentMarks(marks), marks), null);
});

test("tutor ink is not a change", () => {
  assert.equal(diffStrokes(studentMarks([ink("a", 1)]), [ink("a", 1), tutor]), null);
});

test("added and erased strokes are both reported", () => {
  const c = diffStrokes(studentMarks([ink("a", 1), ink("b", 2)]), [ink("a", 1), ink("c", 3)]);
  assert.deepEqual(c, { added: [{ id: "c", pts: [[3, 0]] }], erased: [{ id: "b", pts: [[2, 0]] }] });
});

test("model view maps to page pixels and drops points closer than 6px", () => {
  const c = { added: [{ id: "a", pts: [[0, 0], [1, 0], [2, 0], [5, 0], [6, 0]] as [number, number][] }], erased: [] };
  // k = 2, shifted by (10, 20): world x 0, 1, 2, 5, 6 → page x 10, 12, 14, 20, 22; the end point is always kept
  assert.deepEqual(changeForModel(c, { k: 2, x: 10, y: 20 }), {
    added: [{ box: [10, 20, 22, 20], pts: [[10, 20], [20, 20], [22, 20]] }],
    erased: [],
  });
});

test("the student's highlights and typed text count as new", () => {
  const hl: Mark = { id: "h", by: "you", kind: "highlight", pts: [{ x: 1, y: 0 }], s: 1 };
  const words: Mark = { id: "w", by: "you", kind: "text", pts: [{ x: 2, y: 0 }], text: "a", s: 1 };
  assert.deepEqual(diffStrokes(new Map(), [hl, words])?.added.map((s) => s.id), ["h", "w"]);
});
