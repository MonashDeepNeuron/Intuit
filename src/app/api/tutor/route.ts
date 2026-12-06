import Anthropic from "@anthropic-ai/sdk";
import { getChange } from "@/lib/change-store";
import { CONTEXT_LIMIT, fitTurns } from "@/lib/context";
import { CAP_USD, budgetMessage, charge, overBudget, spent } from "@/lib/spend";
import { MODEL, REQUEST_BASE, type TutorBody, bodyProblem, buildTutorMessages, recentTurns } from "@/lib/tutor-request";

export type { TutorReply } from "@/lib/tutor-request";

const client = new Anthropic();

export async function POST(req: Request) {
  if (overBudget()) return Response.json({ error: budgetMessage() }, { status: 402 }); // resets when the server restarts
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

    const turnUsd = charge(MODEL, res.usage);
    const spend = { turnUsd, spentUsd: spent(), capUsd: CAP_USD, model: MODEL };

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
