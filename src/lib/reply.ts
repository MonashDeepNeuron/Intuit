// The tutor's reply: its schema, and reading it from a response. The reply is the last text block; a tool
// round can leave text before it (such as "I'll search for that"), which isn't JSON.
import { z } from "zod";

export const Reply = z.object({
  say: z.string(),
  about: z.object({ x: z.number(), y: z.number() }).nullable(),
  draw: z.array(
    z.object({
      kind: z.enum(["text", "line", "arrow", "box", "ellipse", "path"]),
      points: z.array(z.object({ x: z.number(), y: z.number() })),
      text: z.string(),
    }),
  ),
  sources: z.array(z.object({ title: z.string(), url: z.string() })),
});
export type TutorReply = z.infer<typeof Reply>;

export function replyFrom(content: { type: string; text?: string }[]): TutorReply | null {
  const last = content.findLast((b) => b.type === "text");
  if (!last?.text) return null;
  try {
    const parsed = Reply.safeParse(JSON.parse(last.text));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
