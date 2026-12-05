// Run: node --test src/lib/context.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { CONTEXT_LIMIT, fitTurns } from "./context.ts";
import type { Turn } from "./pages.ts";

// 6 turns (3 exchanges); the fake counter charges a fixed base plus 10,000 per turn.
const turns: Turn[] = Array.from({ length: 6 }, (_, i) => ({ role: i % 2 ? "assistant" : "user", content: `t${i}` }));
const counter = (base: number) => async (t: Turn[]) => base + t.length * 10_000;

test("the limit is 40,000 tokens", () => {
  assert.equal(CONTEXT_LIMIT, 40_000);
});

test("a conversation that fits is sent whole", async () => {
  assert.deepEqual(await fitTurns(turns.slice(0, 2), counter(5_000)), { turns: turns.slice(0, 2), tokens: 25_000 });
});

test("the oldest exchanges are dropped, a question and its answer together, until it fits", async () => {
  const fit = await fitTurns(turns, counter(5_000)); // 65,000 → drop 2 pairs → 25,000
  assert.deepEqual(fit?.turns.map((t) => t.content), ["t4", "t5"]);
  assert.equal(fit?.tokens, 25_000);
});

test("nothing can be sent when even the page alone is over the limit", async () => {
  assert.equal(await fitTurns(turns, counter(45_000)), null);
});
