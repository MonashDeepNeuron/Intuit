import Anthropic from "@anthropic-ai/sdk";
import { getChange } from "@/lib/change-store";
import { CONTEXT_LIMIT, fitTurns } from "@/lib/context";
import { MODEL, REQUEST_BASE, type TutorBody, bodyProblem, buildTutorMessages, recentTurns } from "@/lib/tutor-request";

export type { TutorReply } from "@/lib/tutor-request";

// USD per million tokens [input, output]; thinking tokens bill as output.
const PRICES: Record<string, [number, number]> = {
  "claude-opus-5-5": [4, 20],
  "claude-sonnet-5-5": [2, 10],
  "claude-haiku-5-5": [0.1, 0.5],
};
const CAP_USD = Number(process.env.TUTOR_BUDGET_USD ?? 2);
let spentUsd = 0; // per server process, resets on restart

const client = new Anthropic();

export async function POST(req: Request) {
  if (spentUsd >= CAP_USD) {
    return Response.json(
      { error: `The $${CAP_USD.toFixed(2)} demo budget is used up. Restart the server or raise TUTOR_BUDGET_USD.` },
      { status: 402 },
    );
  }
  const raw = (await req.json().catch(() => null)) as TutorBody | null;
  const problem = bodyProblem(raw);
  if (problem) return Response.json({ error: problem }, { status: 400 });
  const tutorBody = raw!;
  const change = getChange();

  try {
    // The whole conversation of the page, dropping the oldest exchanges until it fits the limit.
    const fit = await fitTurns(recentTurns(tutorBody.history), async (history) => {
      const r = await client.messages.countTokens({ ...REQUEST_BASE, messages: buildTutorMessages({ ...tutorBody, history }, change) });
      return r.input_tokens;
    });
    if (!fit) {
      return Response.json(
        { error: `This question is over the ${CONTEXT_LIMIT.toLocaleString()}-token limit even without the earlier conversation. Clear some of the page and try again.` },
        { status: 413 },
      );
    }
    const res = await client.messages.parse({
      ...REQUEST_BASE,
      max_tokens: 3000,
      messages: buildTutorMessages({ ...tutorBody, history: fit.turns }, change),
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
