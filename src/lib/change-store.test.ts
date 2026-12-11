// Run: node --test src/lib/change-store.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { CHANGE_LIMITS, changeStats, getChange, setChange } from "./change-store.ts";

const change = { added: [{ id: "a", pts: [[0, 0]] as [number, number][] }], erased: [] };

test("a cleared change is dropped from the store", () => {
  setChange("s", "p", change);
  assert.deepEqual(getChange("s", "p"), change);
  setChange("s", "p", null);
  assert.equal(getChange("s", "p"), null);
  assert.equal(changeStats().entries, 0);
});

test("changes are kept per session: the same page id in another browser is a different page", () => {
  setChange("alice", "main", change);
  assert.equal(getChange("bob", "main"), null);
  setChange("bob", "main", null); // bob clearing his main leaves alice's alone
  assert.deepEqual(getChange("alice", "main"), change);
  setChange("alice", "main", null);
});

test("the store is bounded by bytes, not only by pages", () => {
  const big = { added: [{ id: "b", pts: Array.from({ length: 50_000 }, (_, i) => [i, i] as [number, number]) }], erased: [] };
  for (let i = 0; i < 100; i++) setChange(`s${i}`, "main", big);
  assert.ok(changeStats().bytes <= CHANGE_LIMITS.maxBytes);
  assert.equal(getChange("s0", "main"), null);
  assert.ok(getChange("s99", "main"));
});
