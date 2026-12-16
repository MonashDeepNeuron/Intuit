import Anthropic from "@anthropic-ai/sdk";
import { getChange } from "@/lib/change-store";
import { CONTEXT_LIMIT } from "@/lib/context";
import { MAX_TUTOR_BODY } from "@/lib/limits";
import { readJson } from "@/lib/read-body";
import { sessionFrom } from "@/lib/session";
import { REQUEST_BASE, type TutorBody, bodyProblem, buildTutorMessages, recentTurns } from "@/lib/tutor-request";

// How many tokens the next question would use, and on what. Counting is free (no model call).
// Each part is measured by counting the request with it and without it.
const client = new Anthropic();

export async function POST(req: Request) {
  const raw = await readJson(req, MAX_TUTOR_BODY);
  if (!raw.ok) return Response.json({ error: raw.error }, { status: raw.status });
  const body = raw.value as TutorBody | null;
  const problem = bodyProblem(body);
  if (problem) return Response.json({ error: problem }, { status: 400 });
  const change = getChange(sessionFrom(req).id, body!.pageId);
  const history = recentTurns(body!.history);
  const none = { tree: false, page: false, closeup: false, changes: false };
  const steps = [
    { ...body!, history: [] as TutorBody["history"], include: none }, // instructions and tools alone
    { ...body!, history, include: none }, // + conversation
    { ...body!, history, include: { ...none, tree: true } }, // + connected pages
    { ...body!, history, include: { ...none, tree: true, page: true } }, // + page picture
    { ...body!, history, include: { ...none, tree: true, page: true, closeup: true } }, // + circled close-up
    { ...body!, history, include: { tree: true, page: true, closeup: true, changes: true } }, // + recent changes = the real question
  ];
  try {
    const counts = await Promise.all(
      steps.map(async ({ include, ...b }) => (await client.messages.countTokens({ ...REQUEST_BASE, messages: buildTutorMessages(b, change, include) })).input_tokens),
    );
    const [instructions, conversation, tree, page, closeup, changes] = counts.map((n, i) => (i ? n - counts[i - 1] : n));
    return Response.json({ total: counts.at(-1), limit: CONTEXT_LIMIT, parts: { instructions, conversation, tree, page, closeup, changes }, pending: change });
  } catch (e) {
    const why = e instanceof Anthropic.APIConnectionError ? "Can't reach Claude to count." : e instanceof Anthropic.APIError ? `Counting failed (${e.status}).` : "Counting failed.";
    return Response.json({ error: why }, { status: 503 });
  }
}
