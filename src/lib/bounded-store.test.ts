// Run: node --test src/lib/bounded-store.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { BoundedStore, ENTRY_OVERHEAD } from "./bounded-store.ts";

const K = ENTRY_OVERHEAD;
const store = (limits: Partial<ConstructorParameters<typeof BoundedStore<string>>[0]> = {}) =>
  new BoundedStore<string>({ maxEntryBytes: 1e6, maxSessionBytes: 1e6, maxBytes: 1e6, maxEntries: 1000, ...limits }, (v) => v.length);

test("a session can't see another session's entry under the same key", () => {
  const s = store();
  s.set("alice", "main", "alice's page");
  s.set("bob", "main", "bob's page");
  assert.equal(s.get("alice", "main"), "alice's page");
  assert.equal(s.get("bob", "main"), "bob's page");
  assert.equal(s.get("carol", "main"), null);
});

test("null clears an entry and gives its bytes back", () => {
  const s = store();
  s.set("a", "p", "x".repeat(100));
  assert.deepEqual(s.stats(), { entries: 1, bytes: 100 + K, sessions: 1 });
  s.set("a", "p", null);
  assert.deepEqual(s.stats(), { entries: 0, bytes: 0, sessions: 0 });
});

test("replacing an entry doesn't count it twice", () => {
  const s = store();
  s.set("a", "p", "x".repeat(100));
  s.set("a", "p", "y".repeat(50));
  assert.deepEqual(s.stats(), { entries: 1, bytes: 50 + K, sessions: 1 });
});

test("an entry larger than the entry limit is refused", () => {
  const s = store({ maxEntryBytes: 1000 });
  assert.equal(s.set("a", "p", "x".repeat(1000)), false);
  assert.equal(s.get("a", "p"), null);
  assert.equal(s.set("a", "p", "x".repeat(10)), true);
});

test("a session over its share loses its own oldest entries, not anyone else's", () => {
  const s = store({ maxSessionBytes: 3 * (100 + K) });
  s.set("other", "keep", "x".repeat(100));
  for (const k of ["p1", "p2", "p3", "p4"]) s.set("a", k, "x".repeat(100));
  assert.equal(s.get("a", "p1"), null);
  assert.ok(s.get("a", "p2") && s.get("a", "p4"));
  assert.ok(s.get("other", "keep"));
});

test("the whole store stays under its byte limit, dropping the least recently set", () => {
  const s = store({ maxBytes: 5 * (1000 + K) });
  for (let i = 0; i < 20; i++) s.set(`session${i}`, "main", "x".repeat(1000));
  assert.ok(s.stats().bytes <= 5 * (1000 + K));
  assert.equal(s.get("session0", "main"), null);
  assert.ok(s.get("session19", "main"));
});

test("many tiny entries can't get past the entry count", () => {
  const s = store({ maxEntries: 10 });
  for (let i = 0; i < 100; i++) s.set(`s${i}`, "p", "");
  assert.equal(s.stats().entries, 10);
});
