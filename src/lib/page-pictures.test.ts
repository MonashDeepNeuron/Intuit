// Run: node --test src/lib/page-pictures.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Mark } from "./marks.ts";
import { MAX_PICTURES, getPicture, pageArea, setPicture, storedPictures, viewPage } from "./page-pictures.ts";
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
  setPicture("p", pic);
  const shown = viewPage(tree, "p");
  assert.equal(typeof shown, "object");
  assert.deepEqual((shown as { type: string }[]).map((b) => b.type), ["text", "image"]);
  setPicture("gone", pic);
  assert.equal(viewPage(tree, "gone"), 'No page with id "gone".'); // hidden pages aren't in the tree
  assert.equal(viewPage(tree, "main"), "No picture of that page yet. Use read_notes instead.");
});

test("the picture store drops cleared pictures and keeps at most MAX_PICTURES", () => {
  setPicture("p", null);
  assert.equal(getPicture("p"), null);
  for (let i = 0; i <= MAX_PICTURES; i++) setPicture(`x${i}`, pic);
  assert.equal(storedPictures(), MAX_PICTURES);
  assert.equal(getPicture("x0"), null);
});
