import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { MAX_NOTES_BODY } from "@/lib/limits";
import { readJson } from "@/lib/read-body";
import { budgetMessage, charge, overBudget } from "@/lib/spend";

// Writes a page's notes in the background: a short text version of the page that the tutor reads on other
// pages of the tree. A small, cheap model is plenty for this.
const MODEL = "claude-haiku-5-5";
const client = new Anthropic();

const Notes = z.object({ title: z.string(), line: z.string(), summary: z.string() });
const Body = z.object({
  image: z.string().max(3_000_000),
  // A fresh node: the image is a close-up of its handwriting, and only the title is wanted.
  titleOnly: z.boolean().optional(),
  title: z.string().max(200).nullable(), // keep it: the page's title comes from the node's handwriting
  parentTitle: z.string().max(200).nullable(),
  history: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(20_000) })).max(200),
});

const SYSTEM = `You keep study notes for one page of a student's canvas, where they work with a tutor. The notes let the tutor on other pages know what this page holds. Reply with:
- title: what the page is about, in a few words. If a title is given, keep it exactly.
- line: one sentence (under 15 words) saying what is on the page.
- summary: under 120 words. What the student wrote (equations and results exactly, in plain text), and what the student and tutor established in the conversation, including mistakes fixed and what is still open. Facts only; no advice.
If the page is empty, say so briefly.`;

export async function POST(req: Request) {
  if (overBudget()) return Response.json({ error: budgetMessage() }, { status: 402 });
  const raw = await readJson(req, MAX_NOTES_BODY);
  if (!raw.ok) return Response.json({ error: raw.error }, { status: raw.status });
  const body = Body.safeParse(raw.value);
  if (!body.success) return Response.json({ error: "Not a valid notes request." }, { status: 400 });
  const { image, titleOnly, title, parentTitle, history } = body.data;
  const talk = history.map((t) => `${t.role === "user" ? "Student" : "Tutor"}: ${t.content}`).join("\n");
  const text = titleOnly
    ? "This is a student's handwriting, circled to make a new page about it. Write the handwriting as text for the title (fix nothing, add nothing). line and summary: empty strings."
    : [
        title ? `Title (keep it): ${title}` : "This is the student's main page.",
        parentTitle && `This page sits under the page "${parentTitle}".`,
        talk ? `Conversation on this page:\n${talk}` : "No conversation on this page yet.",
        "The image is the page.",
      ]
        .filter(Boolean)
        .join("\n");
  try {
    const res = await client.messages.parse({
      model: MODEL,
      max_tokens: 600,
      system: SYSTEM,
      output_config: { format: zodOutputFormat(Notes) },
      messages: [{ role: "user", content: [{ type: "image", source: { type: "base64", media_type: "image/jpeg", data: image } }, { type: "text", text }] }],
    });
    charge(MODEL, res.usage);
    if (!res.parsed_output) return Response.json({ error: "No notes." }, { status: 502 });
    return Response.json({ notes: { ...res.parsed_output, title: title ?? res.parsed_output.title } });
  } catch (e) {
    const status = e instanceof Anthropic.APIError ? (e.status ?? 500) : 500;
    return Response.json({ error: "Couldn't write notes." }, { status });
  }
}
