// Run: node --test src/lib/read-body.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { readJson } from "./read-body.ts";

const post = (body: BodyInit, headers: Record<string, string> = {}) =>
  new Request("http://localhost/api/x", { method: "POST", body, headers, duplex: "half" } as RequestInit);

test("reads JSON within the limit", async () => {
  assert.deepEqual(await readJson(post(JSON.stringify({ a: 1 })), 100), { ok: true, value: { a: 1 } });
});

test("refuses a declared length over the limit without reading", async () => {
  const r = await readJson(post("{}", { "content-length": "5000" }), 100);
  assert.equal(r.ok, false);
  assert.equal(!r.ok && r.status, 413);
});

test("cuts off a streamed body that grows past the limit", async () => {
  let sent = 0;
  const stream = new ReadableStream<Uint8Array>({
    pull(c) {
      sent += 1000;
      c.enqueue(new Uint8Array(1000).fill(32));
      if (sent > 1e6) c.close();
    },
  });
  const r = await readJson(post(stream), 10_000);
  assert.equal(!r.ok && r.status, 413);
  assert.ok(sent < 100_000, `read ${sent} bytes before stopping`);
});

test("bad JSON is a 400", async () => {
  const r = await readJson(post("{nope"), 100);
  assert.equal(!r.ok && r.status, 400);
});
