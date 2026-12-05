// Run: node --test src/lib/pages.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Mark } from "../components/board.tsx";
import { UNDO_LIMIT, newPage, undo, withMarks } from "./pages.ts";

const ink = (id: string): Mark => ({ id, by: "you", kind: "ink", pts: [{ x: 0, y: 0 }], s: 1 });

test("withMarks records the previous marks as an undo step", () => {
  const p = withMarks(withMarks(newPage(), [ink("a")]), [ink("a"), ink("b")]);
  assert.deepEqual(p.marks.map((m) => m.id), ["a", "b"]);
  assert.deepEqual(p.past.map((ms) => ms.map((m) => m.id)), [[], ["a"]]);
});

test("undo history keeps only the last UNDO_LIMIT steps", () => {
  let p = newPage();
  for (let i = 0; i <= UNDO_LIMIT; i++) p = withMarks(p, [ink(String(i))]);
  assert.equal(UNDO_LIMIT, 50);
  assert.equal(p.past.length, 50);
  assert.deepEqual(p.past[0].map((m) => m.id), ["0"]); // the empty start was dropped
});

test("undo restores the previous marks and shortens the history", () => {
  const p = undo(withMarks(withMarks(newPage(), [ink("a")]), [ink("b")]));
  assert.deepEqual(p.marks.map((m) => m.id), ["a"]);
  assert.equal(p.past.length, 1);
});

test("undo on a page with no history returns the same page", () => {
  const p = newPage();
  assert.equal(undo(p), p);
});

test("pages keep their id, conversation and seen strokes through edits", () => {
  const p = { ...newPage("x"), turns: [{ role: "user" as const, content: "hi" }] };
  const q = undo(withMarks(p, [ink("a")]));
  assert.equal(q.id, "x");
  assert.equal(q.turns, p.turns);
  assert.equal(q.seen, p.seen);
});
