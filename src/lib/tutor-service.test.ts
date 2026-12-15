import assert from "node:assert/strict";
import { test } from "node:test";
import { mockTutor } from "./mock-tutor.ts";
import { createWebTutor } from "./web-tutor.ts";
import type { TutorBody } from "./tutor-body.ts";

const body: TutorBody = {
  said: "How do I start?",
  image: "",
  width: 800,
  height: 600,
  view: { k: 1, x: 0, y: 0 },
  history: [],
  pageId: "main",
  tree: [],
};

test("mock replies are deterministic and carry no model usage or external sources", async () => {
  const reply = await mockTutor.ask(body);
  assert.deepEqual(await mockTutor.ask(body), reply);
  assert.equal(reply.say, "What have you tried so far, and what does that tell you?");
  assert.deepEqual(reply.sources, []);
  assert.equal(reply.spend, undefined);
  assert.equal(reply.about, null);
  assert.notEqual((await mockTutor.ask({ ...body, said: "" })).say, reply.say);
  assert.equal(await mockTutor.count(body), null);
});

test("mock tutor anchors a lasso reply without a JPEG and supplies a local node title", async () => {
  const focusPoint = { x: 180, y: 120 };
  const reply = await mockTutor.ask(body, focusPoint);
  assert.deepEqual(reply.about, focusPoint);
  assert.match(reply.say, /circled area/);
  const notes = await mockTutor.writeNotes({ titleOnly: true, history: [] });
  assert.deepEqual(notes, { title: "Study node", line: "", summary: "" });
});

test("web adapter keeps all five existing same-origin POST contracts", async () => {
  const calls: { path: string; body: unknown }[] = [];
  const tutor = createWebTutor(async (input, request) => {
    const path = String(input);
    assert.equal(request?.method, "POST");
    assert.equal(new Headers(request.headers).get("Content-Type"), "application/json");
    calls.push({ path, body: JSON.parse(String(request.body)) });
    return Response.json(path === "/api/notes" ? { notes: { title: "My notes" } } : {});
  });
  await tutor.syncChange("main", null);
  await tutor.savePicture("main", null);
  const notes = { titleOnly: true, history: [] };
  assert.equal((await tutor.writeNotes(notes))?.title, "My notes");
  await tutor.count(body);
  await tutor.ask(body, { x: 2, y: 3 });
  assert.deepEqual(calls, [
    { path: "/api/changes", body: { pageId: "main", change: null } },
    { path: "/api/pictures", body: { pageId: "main", picture: null } },
    { path: "/api/notes", body: notes },
    { path: "/api/context", body },
    { path: "/api/tutor", body },
  ]);
});

test("web adapter exposes a tutor error and keeps optional context and notes failures recoverable", async () => {
  const tutor = createWebTutor(async () => Response.json({ error: "Budget used." }, { status: 402 }));
  await assert.rejects(tutor.ask(body), /Budget used/);
  assert.equal(await tutor.count(body), null);
  assert.equal(await tutor.writeNotes({ history: [] }), null);
});
