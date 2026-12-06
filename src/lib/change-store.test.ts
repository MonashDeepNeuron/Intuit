// Run: node --test src/lib/change-store.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { MAX_PAGES, getChange, setChange, storedPages } from "./change-store.ts";

const change = { added: [{ id: "a", pts: [[0, 0]] as [number, number][] }], erased: [] };

test("a cleared change is dropped from the store", () => {
  setChange("p", change);
  assert.deepEqual(getChange("p"), change);
  setChange("p", null);
  assert.equal(getChange("p"), null);
  assert.equal(storedPages(), 0);
});

test("the store keeps at most MAX_PAGES pages, dropping the least recently set", () => {
  for (let i = 0; i <= MAX_PAGES; i++) setChange(`p${i}`, change);
  assert.equal(storedPages(), MAX_PAGES);
  assert.equal(getChange("p0"), null);
  assert.deepEqual(getChange(`p${MAX_PAGES}`), change);
});
