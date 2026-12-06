import Anthropic from "@anthropic-ai/sdk";
import { getChange } from "@/lib/change-store";
import { CONTEXT_LIMIT, fitTurns } from "@/lib/context";
import { CAP_USD, budgetMessage, charge, overBudget, spent } from "@/lib/spend";
import { readNotes } from "@/lib/tree-context";
import { MODEL, READ_NOTES, REQUEST_BASE, type TutorBody, type TutorReply, bodyProblem, buildTutorMessages, recentTurns } from "@/lib/tutor-request";

export type { TutorReply } from "@/lib/tutor-request";
// What the answer looked up: pages of the tree it read, and web searches.
export type Looked = { pages: string[]; searches: number };

// Reading notes and searching take a few rounds at most; this stops a runaway loop.
const MAX_ROUNDS = 6;

const client = new Anthropic();

// An assistant turn sent back to continue it: text blocks lose the parsed copy the SDK adds.
const resend = (content: Anthropic.ContentBlock[]): Anthropic.ContentBlockParam[] =>
  content.map((b) => (b.type === "text" ? { type: "text", text: b.text } : (b as Anthropic.ContentBlockParam)));

export async function POST(req: Request) {
  if (overBudget()) return Response.json({ error: budgetMessage() }, { status: 402 }); // resets when the server restarts
  const raw = (await req.json().catch(() => null)) as TutorBody | null;
  const problem = bodyProblem(raw);
  if (problem) return Response.json({ error: problem }, { status: 400 });
  const tutorBody = raw!;
  const tree = tutorBody.tree ?? [];
  const change = getChange(tutorBody.pageId);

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

    let messages = buildTutorMessages({ ...tutorBody, history: fit.turns }, change);
    const looked: Looked = { pages: [], searches: 0 };
    const found = new Set<string>(); // URLs that came back from a search: the only sources kept
    let turnUsd = 0;
    let reply: TutorReply | null = null;
    let refused = false;
    for (let round = 0; round < MAX_ROUNDS; round++) {
      // Stop between rounds once the cap is reached. Searches are capped by the API across all rounds of
      // one answer (max_uses counts the whole turn), so MAX_SEARCHES holds without counting here.
      if (round > 0 && overBudget()) break;
      const res = await client.messages.parse({ ...REQUEST_BASE, max_tokens: 3000, messages });
      const searches = res.usage.server_tool_use?.web_search_requests ?? 0;
      looked.searches += searches;
      turnUsd += charge(MODEL, res.usage, searches);
      for (const b of res.content) {
        if (b.type === "web_search_tool_result" && Array.isArray(b.content)) for (const r of b.content) found.add(r.url);
      }
      if (res.stop_reason === "tool_use") {
        const results: Anthropic.ToolResultBlockParam[] = res.content.flatMap((b): Anthropic.ToolResultBlockParam[] => {
          if (b.type !== "tool_use") return [];
          const id = b.name === READ_NOTES ? String((b.input as { page_id?: unknown }).page_id ?? "") : "";
          if (id) looked.pages.push(tree.find((n) => n.id === id)?.title ?? id);
          return [{ type: "tool_result", tool_use_id: b.id, content: b.name === READ_NOTES ? readNotes(tree, id) : "Unknown tool." }];
        });
        messages = [...messages, { role: "assistant", content: resend(res.content) }, { role: "user", content: results }];
        continue;
      }
      if (res.stop_reason === "pause_turn") {
        messages = [...messages, { role: "assistant", content: resend(res.content) }]; // a long search: carry on
        continue;
      }
      refused = res.stop_reason === "refusal";
      reply = res.parsed_output;
      break;
    }
    const spend = { turnUsd, spentUsd: spent(), capUsd: CAP_USD, model: MODEL, looked };

    if (refused || !reply) {
      return Response.json({ say: "Sorry, I couldn't work that one out. Could you say it another way?", draw: [], sources: [], spend });
    }
    return Response.json({ ...reply, sources: reply.sources.filter((s) => found.has(s.url)), spend });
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
