// Run: node --test src/lib/session.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { SESSION_COOKIE, json, sessionFrom } from "./session.ts";

const id = "0b6f2c1e-4f7a-4c2d-9e8b-1a2b3c4d5e6f";
const req = (cookie?: string, url = "http://localhost/api/x") => new Request(url, { headers: cookie ? { cookie } : {} });

test("the session comes from the cookie", () => {
  assert.deepEqual(sessionFrom(req(`theme=dark; ${SESSION_COOKIE}=${id}; other=1`)), { id, fresh: false });
});

test("no cookie, or a malformed one, gives a fresh random id", () => {
  for (const r of [req(), req(`${SESSION_COOKIE}=main`), req(`${SESSION_COOKIE}=${id}x`), req(`x${SESSION_COOKIE}=${id}`)]) {
    const s = sessionFrom(r);
    assert.equal(s.fresh, true);
    assert.notEqual(s.id, id);
    assert.match(s.id, /^[0-9a-f-]{36}$/);
  }
  assert.notEqual(sessionFrom(req()).id, sessionFrom(req()).id);
});

test("a fresh session's answer sets an httpOnly cookie, Secure over https", () => {
  const fresh = sessionFrom(req());
  const set = json({ ok: true }, fresh, req()).headers.get("set-cookie")!;
  assert.ok(set.startsWith(`${SESSION_COOKIE}=${fresh.id};`));
  assert.match(set, /HttpOnly/);
  assert.match(set, /SameSite=Lax/);
  assert.doesNotMatch(set, /Secure/);
  assert.match(json({}, fresh, req(undefined, "https://intuit.example/api/x")).headers.get("set-cookie")!, /Secure/);
  assert.equal(json({}, { id, fresh: false }, req()).headers.get("set-cookie"), null);
});
