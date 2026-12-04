import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { getChange } from "@/lib/change-store";
import { changeForModel } from "@/lib/changes";
import { TEACHING_FLOW } from "@/lib/teaching";

const MODEL = process.env.TUTOR_MODEL ?? "claude-opus-5-5";
// USD per million tokens [input, output]; thinking tokens bill as output.
const PRICES: Record<string, [number, number]> = {
  "claude-opus-5-5": [4, 20],
  "claude-sonnet-5-5": [2, 10],
  "claude-haiku-5-5": [0.1, 0.5],
};
const CAP_USD = Number(process.env.TUTOR_BUDGET_USD ?? 2);
let spentUsd = 0; // per server process, resets on restart

const Reply = z.object({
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

const client = new Anthropic();

export async function POST(req: Request) {
  if (spentUsd >= CAP_USD) {
    return Response.json(
      { error: `The $${CAP_USD.toFixed(2)} demo budget is used up. Restart the server or raise TUTOR_BUDGET_USD.` },
      { status: 402 },
    );
  }
  const { said, image, focus, width, height, view, history } = (await req.json()) as {
    said: string;
    image: string;
    focus?: string;
    width: number;
    height: number;
    view: { k: number; x: number; y: number };
    history: Anthropic.MessageParam[];
  };
  if (![view?.k, view?.x, view?.y].every(Number.isFinite)) {
    return Response.json({ error: "Missing page view." }, { status: 400 });
  }
  const change = getChange();
  if (image.length + (focus?.length ?? 0) > 3_000_000) {
    return Response.json({ error: "The page snapshot is too large." }, { status: 413 });
  }

  const content: Anthropic.ContentBlockParam[] = [
    { type: "image", source: { type: "base64", media_type: "image/jpeg", data: image } },
  ];
  if (focus) {
    content.push(
      { type: "text", text: "Close-up of the area the student circled:" },
      { type: "image", source: { type: "base64", media_type: "image/jpeg", data: focus } },
    );
  }
  if (change) {
    content.push({
      type: "text",
      text: `What the student added or erased since you last looked, in the first image's pixel coordinates (box is [x0, y0, x1, y1]; pts trace each new stroke). Use it to see what is new; the image shows how it looks:
${JSON.stringify(changeForModel(change, view))}`,
    });
  }
  content.push({
    type: "text",
    text: [
      `The first image is the page as the student sees it, ${width}×${height}px. Your ink is blue, theirs is dark grey.`,
      focus &&
        "They circled part of the page with an orange dashed loop, and their question is about what's inside it. Answer about that part only, and put your marks right beside the loop, using the first image's coordinates.",
      `Student said: ${said || `(nothing; they want you to look at the ${focus ? "circled part" : "page"})`}`,
    ]
      .filter(Boolean)
      .join("\n"),
  });

  try {
    const res = await client.messages.parse({
      model: MODEL,
      max_tokens: 3000,
      system: TEACHING_FLOW,
      output_config: { effort: "low", format: zodOutputFormat(Reply) },
      messages: [...history, { role: "user", content }],
    });

    const [pin, pout] = PRICES[MODEL] ?? PRICES["claude-opus-5-5"];
    const turnUsd = (res.usage.input_tokens * pin + res.usage.output_tokens * pout) / 1e6;
    spentUsd += turnUsd;
    const spend = { turnUsd, spentUsd, capUsd: CAP_USD, model: MODEL };

    if (res.stop_reason === "refusal" || !res.parsed_output) {
      return Response.json({ say: "Sorry, I couldn't work that one out. Could you say it another way?", draw: [], spend });
    }
    return Response.json({ ...res.parsed_output, spend });
  } catch (e) {
    if (e instanceof Anthropic.APIConnectionError) {
      return Response.json({ error: "Can't reach Claude. Check the internet connection and try again." }, { status: 503 });
    }
    if (e instanceof Anthropic.APIError && e.message.includes("credit balance")) {
      return Response.json(
        { error: "The Anthropic account behind this API key has no credits. Add credits, or restart the server with a funded ANTHROPIC_API_KEY." },
        { status: 402 },
      );
    }
    if (e instanceof Anthropic.APIError) {
      return Response.json({ error: `Claude returned an error (${e.status}): ${e.message}` }, { status: e.status ?? 500 });
    }
    throw e;
  }
}
