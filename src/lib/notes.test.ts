// Run: node --test src/lib/notes.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Mark } from "./marks.ts";
import { notesStale, writtenFrom } from "./notes.ts";
import { newPage, withMarks } from "./pages.ts";

const ink: Mark = { id: "a", by: "you", kind: "ink", pts: [{ x: 0, y: 0 }], s: 1 };

test("an empty page needs no notes", () => {
  assert.equal(notesStale(newPage()), false);
});

test("notes go stale when the page changes, and fresh once written from it", () => {
  const p = withMarks(newPage(), [ink]);
  assert.equal(notesStale(p), true);
  const done = { ...p, notesFor: writtenFrom(p) };
  assert.equal(notesStale(done), false);
  assert.equal(notesStale({ ...done, turns: [{ role: "user", content: "hi" }] }), true);
  assert.equal(notesStale(withMarks(done, [])), true);
});
