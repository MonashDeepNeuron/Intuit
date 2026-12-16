import { z } from "zod";
import { getChange, setChange } from "@/lib/change-store";
import { readJson } from "@/lib/read-body";
import { json, sessionFrom } from "@/lib/session";

// The client posts what changed since the tutor last looked. Nothing here calls the model:
// /api/tutor attaches the latest change when the student asks a question. Kept per browser session.
const MAX_BODY = 2_000_000;
const Stroke = z.object({ id: z.string().max(64), pts: z.array(z.tuple([z.number(), z.number()])).min(1).max(5_000) });
const Body = z.object({
  pageId: z.string().min(1).max(64),
  change: z.object({ added: z.array(Stroke).max(2_000), erased: z.array(Stroke).max(2_000) }).nullable(),
});

export async function POST(req: Request) {
  const session = sessionFrom(req);
  const raw = await readJson(req, MAX_BODY);
  if (!raw.ok) return json({ error: raw.error }, session, req, { status: raw.status });
  const body = Body.safeParse(raw.value);
  if (!body.success) return json({ error: "Not a valid change." }, session, req, { status: 400 });
  if (!setChange(session.id, body.data.pageId, body.data.change)) return json({ error: "That change is too large." }, session, req, { status: 413 });
  return json({ ok: true }, session, req);
}

// For checking what the tutor would get on the next question from this browser: /api/changes?page=main
export async function GET(req: Request) {
  const session = sessionFrom(req);
  return json({ change: getChange(session.id, new URL(req.url).searchParams.get("page") ?? "main") }, session, req);
}
