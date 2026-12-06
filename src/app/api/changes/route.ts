import { z } from "zod";
import { getChange, setChange } from "@/lib/change-store";

// The client posts what changed since the tutor last looked. Nothing here calls the model:
// /api/tutor attaches the latest change when the student asks a question.
const Stroke = z.object({ id: z.string().max(64), pts: z.array(z.tuple([z.number(), z.number()])).min(1).max(20_000) });
const Body = z.object({
  pageId: z.string().max(64),
  change: z.object({ added: z.array(Stroke).max(2_000), erased: z.array(Stroke).max(2_000) }).nullable(),
});

export async function POST(req: Request) {
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return Response.json({ error: "Not a valid change." }, { status: 400 });
  setChange(body.data.pageId, body.data.change);
  return Response.json({ ok: true });
}

// For checking what the tutor would get on the next question: /api/changes?page=main
export async function GET(req: Request) {
  return Response.json({ change: getChange(new URL(req.url).searchParams.get("page") ?? "main") });
}
