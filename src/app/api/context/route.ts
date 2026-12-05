import Anthropic from "@anthropic-ai/sdk";
import { getChange } from "@/lib/change-store";
import { CONTEXT_LIMIT } from "@/lib/context";
import { REQUEST_BASE, type TutorBody, bodyProblem, buildTutorMessages, recentTurns } from "@/lib/tutor-request";

// How many tokens the next question would use, and on what. Counting is free (no model call).
// Each part is measured by counting the request with it and without it.
const client = new Anthropic();

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as TutorBody | null;
  const problem = bodyProblem(body);
  if (problem) return Response.json({ error: problem }, { status: 400 });
  const change = getChange();
  const history = recentTurns(body!.history);
  const none = { page: false, closeup: false, changes: false };
  const steps = [
    { ...body!, history: [] as TutorBody["history"], include: none }, // instructions alone
    { ...body!, history, include: none }, // + conversation
    { ...body!, history, include: { ...none, page: true } }, // + page picture
    { ...body!, history, include: { ...none, page: true, closeup: true } }, // + circled close-up
    { ...body!, history, include: { page: true, closeup: true, changes: true } }, // + recent changes = the real question
  ];
  try {
    const counts = await Promise.all(
      steps.map(async ({ include, ...b }) => (await client.messages.countTokens({ ...REQUEST_BASE, messages: buildTutorMessages(b, change, include) })).input_tokens),
    );
    const [instructions, conversation, page, closeup, changes] = counts.map((n, i) => (i ? n - counts[i - 1] : n));
    return Response.json({ total: counts[4], limit: CONTEXT_LIMIT, parts: { instructions, conversation, page, closeup, changes }, pending: change });
  } catch (e) {
    const why = e instanceof Anthropic.APIConnectionError ? "Can't reach Claude to count." : e instanceof Anthropic.APIError ? `Counting failed (${e.status}).` : "Counting failed.";
    return Response.json({ error: why }, { status: 503 });
  }
}
