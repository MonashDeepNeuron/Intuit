// Run: node --test src/lib/page-pictures.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Mark } from "./marks.ts";
import { PICTURE_LIMITS, getPicture, pageArea, pictureStats, setPicture, viewPage } from "./page-pictures.ts";
import type { TreeNode } from "./tree-context.ts";

const ink = (pts: { x: number; y: number }[]): Mark => ({ id: "a", by: "you", kind: "ink", pts, s: 1 });

test("pageArea covers every mark but tutor notes, and is null for an empty page", () => {
  assert.equal(pageArea([]), null);
  const note: Mark = { id: "n", by: "tutor", kind: "note", pts: [{ x: 5000, y: 5000 }], text: "hi", delay: 0, s: 1 };
  const text: Mark = { id: "t", by: "you", kind: "text", pts: [{ x: 100, y: 100 }], text: "abcd", s: 1 };
  const b = pageArea([ink([{ x: 0, y: 0 }, { x: 50, y: 20 }]), text, note])!;
  assert.equal(b.x0, 0);
  assert.equal(b.y0, 0);
  assert.ok(b.x1 >= 100 + 0.6 * 22 * 4, "text reaches its right edge");
  assert.ok(b.y1 >= 100 + 22 && b.y1 < 1000, "text's height counts, the note doesn't");
});

const pic = { image: "img", width: 10, height: 8 };
const tree: TreeNode[] = [{ id: "main", parent: null, title: "Main", line: "", summary: "" }, { id: "p", parent: "main", title: "P", line: "", summary: "" }];

test("viewPage gives a living page's picture, and plain words otherwise", () => {
  setPicture("s", "p", pic);
  const shown = viewPage("s", tree, "p");
  assert.equal(typeof shown, "object");
  assert.deepEqual((shown as { type: string }[]).map((b) => b.type), ["text", "image"]);
  setPicture("s", "gone", pic);
  assert.equal(viewPage("s", tree, "gone"), 'No page with id "gone".'); // hidden pages aren't in the tree
  assert.equal(viewPage("s", tree, "main"), "No picture of that page yet. Use read_notes instead.");
});

test("one browser's pictures can't be viewed or replaced from another", () => {
  setPicture("alice", "main", pic);
  assert.equal(viewPage("bob", tree, "main"), "No picture of that page yet. Use read_notes instead.");
  setPicture("bob", "main", { image: "bob's", width: 1, height: 1 });
  assert.deepEqual(getPicture("alice", "main"), pic);
});

test("the picture store drops cleared pictures and stays under its byte limit", () => {
  setPicture("s", "p", null);
  assert.equal(getPicture("s", "p"), null);
  const big = { image: "x".repeat(2_000_000), width: 10, height: 10 };
  for (let i = 0; i < 100; i++) setPicture(`s${i}`, "main", big);
  assert.ok(pictureStats().bytes <= PICTURE_LIMITS.maxBytes);
  assert.equal(getPicture("s0", "main"), null);
  assert.ok(getPicture("s99", "main"));
});
