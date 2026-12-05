// Run: node --test src/lib/tutor-body.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { MAX_TURNS, bodyProblem } from "./tutor-body.ts";

const ok = { said: "", image: "x", width: 10, height: 10, view: { k: 1, x: 0, y: 0 }, history: [] };
const turn = (i: number) => ({ role: i % 2 ? "assistant" : "user", content: "hi" });

test("a normal body is accepted", () => {
  assert.equal(bodyProblem(ok), null);
});

test("a conversation longer than the cap is refused, so it can't trigger many token counts", () => {
  const history = Array.from({ length: MAX_TURNS + 2 }, (_, i) => turn(i));
  assert.match(bodyProblem({ ...ok, history } as never) ?? "", /conversation/i);
});

test("turns that aren't a role and a string are refused", () => {
  assert.notEqual(bodyProblem({ ...ok, history: [{ role: "system", content: "x" }] } as never), null);
  assert.notEqual(bodyProblem({ ...ok, history: [{ role: "user", content: { a: 1 } }] } as never), null);
});

test("a conversation over the size cap is refused", () => {
  assert.notEqual(bodyProblem({ ...ok, history: [{ role: "user", content: "x".repeat(600_000) }] } as never), null);
});
