// Run: node --test src/lib/pages.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Mark } from "./marks.ts";
import { UNDO_LIMIT, newFile, newPage, undo, undoFile, withFileMarks, withFiles, withMarks } from "./pages.ts";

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

const pic = { href: "p", w: 10, h: 10 };

test("withFiles appends files and leaves the page's marks and undo alone", () => {
  const p = withMarks(newPage(), [ink("a")]);
  const q = withFiles(p, [newFile("x.pdf", true, [pic, pic]), newFile("y.png", false, [pic])]);
  assert.deepEqual(q.files.map((f) => f.name), ["x.pdf", "y.png"]);
  assert.equal(q.files[0].pictures.length, 2);
  assert.equal(q.marks, p.marks);
  assert.equal(q.past, p.past);
});

test("withFileMarks is one undo step on that file only", () => {
  const f = newFile("x.pdf", true, [pic]);
  const p = withFileMarks(withFileMarks(withFiles(newPage(), [f]), f.id, [ink("a")]), f.id, [ink("a"), ink("b")]);
  assert.deepEqual(p.files[0].marks.map((m) => m.id), ["a", "b"]);
  assert.deepEqual(p.files[0].past.map((ms) => ms.map((m) => m.id)), [[], ["a"]]);
  assert.equal(p.past.length, 0);
});

test("file undo keeps only the last UNDO_LIMIT steps", () => {
  const f = newFile("x", false, [pic]);
  let p = withFiles(newPage(), [f]);
  for (let i = 0; i <= UNDO_LIMIT; i++) p = withFileMarks(p, f.id, [ink(String(i))]);
  assert.equal(p.files[0].past.length, UNDO_LIMIT);
});

test("undoFile restores the file's previous marks", () => {
  const f = newFile("x", false, [pic]);
  const p = undoFile(withFileMarks(withFileMarks(withFiles(newPage(), [f]), f.id, [ink("a")]), f.id, [ink("b")]), f.id);
  assert.deepEqual(p.files[0].marks.map((m) => m.id), ["a"]);
  assert.equal(p.files[0].past.length, 1);
});

test("file changes to an unknown file or with no history return the same page", () => {
  const f = newFile("x", false, [pic]);
  const p = withFiles(newPage(), [f]);
  assert.equal(withFileMarks(p, "nope", [ink("a")]), p);
  assert.equal(undoFile(p, f.id), p);
  assert.equal(undoFile(p, "nope"), p);
});
