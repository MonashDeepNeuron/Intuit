// Builds the request the tutor gets for a question. Server only. /api/tutor sends it and /api/context
// counts it, so the context ring shows exactly what the next question would use.
import type Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { type Change, changeForModel } from "./changes";
import type { Turn } from "./pages";
import { TEACHING_FLOW } from "./teaching";

export const MODEL = process.env.TUTOR_MODEL ?? "claude-opus-5-5";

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
});
export type TutorReply = z.infer<typeof Reply>;

// The parts of a request that don't change between questions.
export const REQUEST_BASE = {
  model: MODEL,
  system: TEACHING_FLOW,
  output_config: { effort: "low" as const, format: zodOutputFormat(Reply) },
};

export type TutorBody = {
  said: string;
  image: string;
  focus?: string;
  width: number;
  height: number;
  view: { k: number; x: number; y: number };
  history: Turn[];
};

// A plain-language problem with the body, or null when it's usable.
export function bodyProblem(b: Partial<TutorBody> | null): string | null {
  if (!b || typeof b.image !== "string" || !Array.isArray(b.history)) return "Missing page snapshot.";
  if (![b.view?.k, b.view?.x, b.view?.y].every(Number.isFinite)) return "Missing page view.";
  if (b.image.length + (b.focus?.length ?? 0) > 3_000_000) return "The page snapshot is too large.";
  return null;
}

// Which parts of the question to include. Leaving parts out is how /api/context measures each one.
type Include = { page: boolean; closeup: boolean; changes: boolean };
const ALL: Include = { page: true, closeup: true, changes: true };

export function buildTutorMessages(body: TutorBody, change: Change | null, include: Include = ALL): Anthropic.MessageParam[] {
  const { said, image, focus, width, height, view, history } = body;
  const content: Anthropic.ContentBlockParam[] = [];
  if (include.page) content.push({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: image } });
  if (include.closeup && focus) {
    content.push(
      { type: "text", text: "Close-up of the area the student circled:" },
      { type: "image", source: { type: "base64", media_type: "image/jpeg", data: focus } },
    );
  }
  if (include.changes && change) {
    content.push({
      type: "text",
      text: `What the student added or erased since you last looked, in the first image's pixel coordinates (box is [x0, y0, x1, y1]; pts trace each new stroke). Use it to see what is new; the image shows how it looks:
${JSON.stringify(changeForModel(change, view))}`,
    });
  }
  content.push({
    type: "text",
    text: [
      include.page && `The first image is the page as the student sees it, ${width}×${height}px. Your ink is coral red; theirs is grey.`,
      focus &&
        "They circled part of the page with an orange dashed loop, and their question is about what's inside it. Answer about that part only, and put your marks right beside the loop, using the first image's coordinates.",
      `Student said: ${said || `(nothing; they want you to look at the ${focus ? "circled part" : "page"})`}`,
    ]
      .filter(Boolean)
      .join("\n"),
  });
  return [...history, { role: "user", content }];
}
