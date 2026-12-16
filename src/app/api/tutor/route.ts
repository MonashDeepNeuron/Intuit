import Anthropic from "@anthropic-ai/sdk";
import { getChange } from "@/lib/change-store";
import { CONTEXT_LIMIT, fitTurns } from "@/lib/context";
import { MAX_TUTOR_BODY } from "@/lib/limits";
import { readJson } from "@/lib/read-body";
import { sessionFrom } from "@/lib/session";
import { CAP_USD, budgetMessage, charge, overBudget, spent } from "@/lib/spend";
import { replyFrom } from "@/lib/reply";
import { viewPage } from "@/lib/page-pictures";
import { readNotes } from "@/lib/tree-context";
import { MODEL, READ_NOTES, REQUEST_BASE, VIEW_PAGE, type TutorBody, type TutorReply, bodyProblem, buildTutorMessages, recentTurns } from "@/lib/tutor-request";

export type { TutorReply } from "@/lib/tutor-request";
// What the answer looked up: pages of the tree whose notes it read, pages it looked at, and web searches.
export type Looked = { pages: string[]; viewed: string[]; searches: number };

// Reading notes and searching take a few rounds at most; this stops a runaway loop.
const MAX_ROUNDS = 6;

const client = new Anthropic();


export async function POST(req: Request) {
  if (overBudget()) return Response.json({ error: budgetMessage() }, { status: 402 }); // resets when the server restarts
  const read = await readJson(req, MAX_TUTOR_BODY);
  if (!read.ok) return Response.json({ error: read.error }, { status: read.status });
  const raw = read.value as TutorBody | null;
  const problem = bodyProblem(raw);
  if (problem) return Response.json({ error: problem }, { status: 400 });
  const tutorBody = raw!;
  const session = sessionFrom(req).id; // no cookie: a fresh id, so no other browser's changes or pictures
  const tree = tutorBody.tree ?? [];
  const change = getChange(session, tutorBody.pageId);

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
    const looked: Looked = { pages: [], viewed: [], searches: 0 };
    const found = new Set<string>(); // URLs that came back from a search: the only sources kept
    let turnUsd = 0;
    let reply: TutorReply | null = null;
    let refused = false;
    let capped = false;
    for (let round = 0; round < MAX_ROUNDS; round++) {
      // Stop between rounds once the cap is reached. Searches are capped by the API across all rounds of
      // one answer (max_uses counts the whole turn), so MAX_SEARCHES holds without counting here.
      if (round > 0 && overBudget()) {
        capped = true;
        break;
      }
      // create, not parse: parse fails on any text block that isn't JSON, which a tool round can leave.
      const res = await client.messages.create({ ...REQUEST_BASE, max_tokens: 3000, messages });
      const searches = res.usage.server_tool_use?.web_search_requests ?? 0;
      looked.searches += searches;
      turnUsd += charge(MODEL, res.usage, searches);
      for (const b of res.content) {
        if (b.type === "web_search_tool_result" && Array.isArray(b.content)) for (const r of b.content) found.add(r.url);
      }
      if (res.stop_reason === "tool_use") {
        const results: Anthropic.ToolResultBlockParam[] = res.content.flatMap((b): Anthropic.ToolResultBlockParam[] => {
          if (b.type !== "tool_use") return [];
          const id = String((b.input as { page_id?: unknown }).page_id ?? "");
          const title = tree.find((n) => n.id === id)?.title ?? id;
          if (b.name === READ_NOTES) {
            looked.pages.push(title);
            return [{ type: "tool_result", tool_use_id: b.id, content: readNotes(tree, id) }];
          }
          if (b.name === VIEW_PAGE) {
            looked.viewed.push(title);
            return [{ type: "tool_result", tool_use_id: b.id, content: viewPage(session, tree, id) }];
          }
          return [{ type: "tool_result", tool_use_id: b.id, content: "Unknown tool.", is_error: true }];
        });
        messages = [...messages, { role: "assistant", content: res.content }, { role: "user", content: results }];
        continue;
      }
      if (res.stop_reason === "pause_turn") {
        messages = [...messages, { role: "assistant", content: res.content }]; // a long search: carry on
        continue;
      }
      refused = res.stop_reason === "refusal";
      reply = replyFrom(res.content);
      break;
    }
    const spend = { turnUsd, spentUsd: spent(), capUsd: CAP_USD, model: MODEL, looked };

    if (capped) return Response.json({ error: budgetMessage(), spend }, { status: 402 });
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
