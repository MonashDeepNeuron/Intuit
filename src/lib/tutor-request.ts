// Builds the request the tutor gets for a question. Server only. /api/tutor sends it and /api/context
// counts it, so the context ring shows exactly what the next question would use.
import type Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { type Change, changeForModel } from "./changes";
import { treeText } from "./tree-context";
import type { TutorBody } from "./tutor-body";
import { TEACHING_FLOW } from "./teaching";

export const MODEL = process.env.TUTOR_MODEL ?? "claude-haiku-5-5";

import { Reply } from "./reply";
export { Reply, type TutorReply } from "./reply";

// How the tutor uses the student's other pages and the web. Kept apart from the teaching flow, which stays
// swappable.
const CONNECTED = `Connected knowledge: the student's pages form a tree, and you may be given the notes of the pages above this one and an index of the others.
- When the question builds on something the student worked out elsewhere, use it: first the notes you were given, then read_notes for any page that looks relevant. Refer to that work ("on your Pythagoras page you found...") rather than re-teaching it.
- Notes are words. When you need to see the work itself (a diagram, a graph, how they set out a step), use view_page to look at the whole of that page.
- Only when no page covers what you need, use web_search (at most 3 searches, usually none). Put every web page you used in "sources" with its title and URL; otherwise "sources" is empty.
- What you find is for guiding and checking. It never changes how you teach: don't hand over what the student should work out.`;

export const READ_NOTES = "read_notes";
export const VIEW_PAGE = "view_page";
export const MAX_SEARCHES = 3;
export const TOOLS: Anthropic.ToolUnion[] = [
  {
    name: READ_NOTES,
    description: "Read the full notes of another page in the student's tree, by its id from the index.",
    input_schema: { type: "object", properties: { page_id: { type: "string" } }, required: ["page_id"] },
  },
  {
    name: VIEW_PAGE,
    description: "Look at a picture of the whole of another page in the student's tree (any page above this one or in the index), by its id.",
    input_schema: { type: "object", properties: { page_id: { type: "string" } }, required: ["page_id"] },
  },
  // Called directly (not through code execution) so the cap of 3 is exact.
  { type: "web_search_20260209", name: "web_search", max_uses: MAX_SEARCHES, allowed_callers: ["direct"] },
];

// The parts of a request that don't change between questions.
export const REQUEST_BASE = {
  model: MODEL,
  system: `${TEACHING_FLOW}\n\n${CONNECTED}`,
  tools: TOOLS,
  output_config: { effort: "low" as const, format: zodOutputFormat(Reply) },
};

export { MAX_TURNS, type TutorBody, bodyProblem, recentTurns } from "./tutor-body";

// Which parts of the question to include. Leaving parts out is how /api/context measures each one.
type Include = { tree: boolean; page: boolean; closeup: boolean; changes: boolean };
const ALL: Include = { tree: true, page: true, closeup: true, changes: true };

export function buildTutorMessages(body: TutorBody, change: Change | null, include: Include = ALL): Anthropic.MessageParam[] {
  const { said, image, focus, width, height, view, history } = body;
  const content: Anthropic.ContentBlockParam[] = [];
  const tree = include.tree && body.tree && treeText(body.tree, body.pageId);
  if (tree) content.push({ type: "text", text: tree });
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
