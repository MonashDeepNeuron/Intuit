import { z } from "zod";
import { setPicture } from "@/lib/page-pictures";
import { readJson } from "@/lib/read-body";
import { json, sessionFrom } from "@/lib/session";

// The browser posts a picture of a whole page whenever its notes are written (null when it is empty), so the
// tutor on other pages can look at it. Kept per browser session. Nothing here calls the model.
const MAX_BODY = 3_000_000;
const Body = z.object({
  pageId: z.string().min(1).max(64),
  picture: z.object({ image: z.string().max(2_500_000), width: z.number().int().positive().max(4096), height: z.number().int().positive().max(4096) }).nullable(),
});

export async function POST(req: Request) {
  const session = sessionFrom(req);
  const raw = await readJson(req, MAX_BODY);
  if (!raw.ok) return json({ error: raw.error }, session, req, { status: raw.status });
  const body = Body.safeParse(raw.value);
  if (!body.success) return json({ error: "Not a valid page picture." }, session, req, { status: 400 });
  if (!setPicture(session.id, body.data.pageId, body.data.picture)) return json({ error: "That picture is too large." }, session, req, { status: 413 });
  return json({ ok: true }, session, req);
}
