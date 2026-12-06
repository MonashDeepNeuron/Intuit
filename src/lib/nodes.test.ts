// Run: node --test src/lib/nodes.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { erasedBy } from "./erase.ts";
import type { Mark, Pt } from "./marks.ts";
import { alive, inLoop, loopStrokes, nodeAt, path, withNode } from "./nodes.ts";
import { newPage, undo, withMarks } from "./pages.ts";

const square: Pt[] = [
  { x: 0, y: 0 },
  { x: 100, y: 0 },
  { x: 100, y: 100 },
  { x: 0, y: 100 },
];
const ink = (id: string, pts: Pt[], node?: string): Mark => ({ id, by: "you", kind: "ink", pts, s: 1, ...(node ? { node } : {}) });
const inside = [{ x: 10, y: 10 }, { x: 50, y: 50 }];

test("inLoop tells inside from outside", () => {
  assert.equal(inLoop({ x: 50, y: 50 }, square), true);
  assert.equal(inLoop({ x: 150, y: 50 }, square), false);
  assert.equal(inLoop({ x: -1, y: 99 }, square), false);
});

test("loopStrokes takes only the student's ink that is wholly inside and not yet a node", () => {
  const marks: Mark[] = [
    ink("in", inside),
    ink("half", [{ x: 50, y: 50 }, { x: 150, y: 50 }]),
    { id: "hl", by: "you", kind: "highlight", pts: inside, s: 1 },
    { id: "tutor", by: "tutor", kind: "path", pts: inside, text: "", delay: 0, s: 1 },
    ink("old", inside, "n0"),
  ];
  assert.deepEqual(loopStrokes(marks, square), ["in"]);
});

test("withNode tags only the listed strokes", () => {
  const out = withNode([ink("a", inside), ink("b", inside)], ["a"], "n1");
  assert.equal((out[0] as { node?: string }).node, "n1");
  assert.equal((out[1] as { node?: string }).node, undefined);
});

test("nodeAt finds the node under a point, and nothing on plain ink", () => {
  const marks = [ink("plain", [{ x: 200, y: 200 }]), ink("a", inside, "n1")];
  assert.equal(nodeAt(marks, { x: 11, y: 11 }, 5), "n1");
  assert.equal(nodeAt(marks, { x: 201, y: 201 }, 5), null);
  assert.equal(nodeAt(marks, { x: 500, y: 500 }, 5), null);
});

test("a node lives while its strokes are on its parent; undo brings it back", () => {
  const main = withMarks(newPage("main"), [ink("a", inside, "n1")]);
  const pages = { main, n1: newPage("n1", "main"), n2: withMarks(newPage("n2", "n1"), []) };
  pages.n1 = withMarks(pages.n1, [ink("b", inside, "n2")]);
  assert.equal(alive(pages, "main"), true);
  assert.equal(alive(pages, "n1"), true);
  assert.equal(alive(pages, "n2"), true);
  const erased = { ...pages, main: withMarks(main, []) };
  assert.equal(alive(erased, "n1"), false);
  assert.equal(alive(erased, "n2"), false); // its parent is gone
  const back = { ...erased, main: undo(erased.main) };
  assert.equal(alive(back, "n1"), true);
  assert.equal(alive(back, "n2"), true);
  assert.equal(alive(pages, "nope"), false);
});

test("path runs from the root to the page", () => {
  const pages = { main: newPage("main"), a: newPage("a", "main"), b: newPage("b", "a") };
  assert.deepEqual(path(pages, "b"), ["main", "a", "b"]);
  assert.deepEqual(path(pages, "main"), ["main"]);
});

test("erasing one stroke of a node erases all of it", () => {
  const marks = [ink("a", [{ x: 0, y: 0 }], "n"), ink("b", [{ x: 500, y: 500 }], "n"), ink("c", [{ x: 900, y: 900 }])];
  assert.deepEqual(erasedBy(marks, { x: 1, y: 1 }, 5).sort(), ["a", "b"]);
});

test("a node page knows its parent", () => {
  assert.equal(newPage("a", "main").parent, "main");
  assert.equal(newPage("main").parent, null);
});
