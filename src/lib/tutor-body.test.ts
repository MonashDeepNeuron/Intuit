// Run: node --test src/lib/tutor-body.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { MAX_TURNS, bodyProblem, recentTurns } from "./tutor-body.ts";

const ok = { said: "", image: "x", width: 10, height: 10, view: { k: 1, x: 0, y: 0 }, history: [], pageId: "main" };
const turn = (i: number) => ({ role: i % 2 ? "assistant" : "user", content: "hi" });

test("a normal body is accepted", () => {
  assert.equal(bodyProblem(ok), null);
});

test("a conversation longer than the cap is accepted; only its newest turns are kept", () => {
  const history = Array.from({ length: MAX_TURNS + 2 }, (_, i) => turn(i));
  assert.equal(bodyProblem({ ...ok, history } as never), null);
  const kept = recentTurns(history as never);
  assert.equal(kept.length, MAX_TURNS);
  assert.deepEqual(kept, history.slice(2));
});

test("turns that aren't a role and a string are refused", () => {
  assert.notEqual(bodyProblem({ ...ok, history: [{ role: "system", content: "x" }] } as never), null);
  assert.notEqual(bodyProblem({ ...ok, history: [{ role: "user", content: { a: 1 } }] } as never), null);
});

test("over the size cap, the oldest turns are left out and what's kept starts with a question", () => {
  const big = "x".repeat(300_000);
  const history = [
    { role: "user", content: big },
    { role: "assistant", content: big },
    { role: "user", content: "q" },
    { role: "assistant", content: "a" },
  ];
  assert.equal(bodyProblem({ ...ok, history } as never), null);
  assert.deepEqual(recentTurns(history as never).map((t) => t.content), ["q", "a"]);
});

test("a body needs a page id", () => {
  assert.equal(bodyProblem({ ...ok, pageId: undefined }), "Missing page id.");
  assert.equal(bodyProblem({ ...ok, pageId: "x".repeat(65) }), "Missing page id.");
});
