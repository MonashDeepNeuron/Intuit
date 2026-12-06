import { z } from "zod";
import { setPicture } from "@/lib/page-pictures";

// The browser posts a picture of a whole page whenever its notes are written (null when it is empty), so the
// tutor on other pages can look at it. Nothing here calls the model.
const Body = z.object({
  pageId: z.string().max(64),
  picture: z.object({ image: z.string().max(2_500_000), width: z.number().int().positive().max(4096), height: z.number().int().positive().max(4096) }).nullable(),
});

export async function POST(req: Request) {
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return Response.json({ error: "Not a valid page picture." }, { status: 400 });
  setPicture(body.data.pageId, body.data.picture);
  return Response.json({ ok: true });
}
