// Run: node --test src/lib/reply.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { replyFrom } from "./reply.ts";

const reply = { say: "Hi", about: null, draw: [], sources: [] };

test("replyFrom reads the last text block, skipping a preamble before a search", () => {
  const content = [
    { type: "text", text: "I'll search for that." },
    { type: "server_tool_use" },
    { type: "text", text: JSON.stringify(reply) },
  ];
  assert.deepEqual(replyFrom(content), reply);
});

test("replyFrom is null for no text, broken JSON or the wrong shape", () => {
  assert.equal(replyFrom([]), null);
  assert.equal(replyFrom([{ type: "text", text: "{ nope" }]), null);
  assert.equal(replyFrom([{ type: "text", text: JSON.stringify({ say: 1 }) }]), null);
});
