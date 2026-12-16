// Run: node --test src/lib/tree-context.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { type TreeNode, readNotes, treeText } from "./tree-context.ts";
import { bodyProblem } from "./tutor-body.ts";

const node = (id: string, parent: string | null, title: string): TreeNode => ({ id, parent, title, line: `${title} line`, summary: `${title} summary` });
// Main → Pythagoras → {Angles, Practice}
const tree = [node("main", null, "Main"), node("py", "main", "Pythagoras"), node("an", "py", "Angles"), node("pr", "py", "Practice")];

test("treeText names the path, gives the ancestors in full and the rest as an index", () => {
  const t = treeText(tree, "pr")!;
  assert.match(t, /You are on: Main › Pythagoras › Practice/);
  assert.ok(t.indexOf("Main summary") < t.indexOf("Pythagoras summary"), "ancestors from the top");
  assert.ok(t.includes("an: Angles — Angles line"), "siblings in the index");
  assert.ok(!t.includes("Angles summary"), "only the index for other pages");
  assert.ok(!t.includes("Practice summary") && !t.includes("pr: Practice"), "the current page is neither");
});

test("treeText is null for a lone main page", () => {
  assert.equal(treeText([node("main", null, "Main")], "main"), null);
});

test("readNotes returns a page's notes, or says there is no such page", () => {
  assert.match(readNotes(tree, "an"), /Angles[\s\S]*Angles summary/);
  assert.equal(readNotes(tree, "zz"), 'No page with id "zz".');
});

test("bodyProblem refuses a malformed or huge tree", () => {
  const ok = { said: "", image: "x", width: 10, height: 10, view: { k: 1, x: 0, y: 0 }, history: [], pageId: "main" };
  assert.equal(bodyProblem({ ...ok, tree }), null);
  assert.equal(bodyProblem({ ...ok, tree: [{ id: 1 }] as unknown as TreeNode[] }), "The page tree is malformed.");
  assert.equal(bodyProblem({ ...ok, tree: Array.from({ length: 501 }, (_, i) => node(String(i), null, "x")) }), "The page tree is too large to send.");
});
