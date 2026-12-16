# Stage 3: nodes and connected knowledge — short design

Date: 2026-12-06. Status: approved by the owner ("build stage 3"). Extends the main spec
(`2026-12-05-glass-ui-revamp-design.md`, sections "Nodes (stage 3)" and "Connected knowledge (stage 3, owner's
request)"), which stays the source of truth for behaviour.

## Intent

Handwriting can become a node: a link to its own page. Pages form a tree, and the tutor on any page draws on
what the student has built elsewhere in the tree, and on the web when the tree doesn't have it.

## Approaches

1. **Node = tagged strokes + a page with a parent; one board keyed by page (picked).** Ink marks carry a
   `node` id; the page record holds the node's page. The board remounts per page and starts from that page's
   saved view. Erase and undo work on marks as today, so the page never has to be deleted.
2. A separate node mark that owns its strokes. Rejected: eraser, lasso, snapshots and the change diff would
   all need to learn a new mark kind.
3. Lift the view into `page.tsx` as controlled state. Rejected: more plumbing for every gesture, no gain.

For the tutor:
1. **A server loop with a `read_notes` tool answered from notes the browser sends (picked).** Ancestors are
   always in the request, the rest is an index, and the tutor reads what it needs.
2. Send every page's notes with every question. Rejected: grows with the tree, and isn't the "look up what's
   relevant" behaviour asked for.

## Decisions (builder's calls)

- **Data.** Ink marks get an optional `node` id. `Page` gains `parent`, `node` (the id its strokes carry on the
  parent), `notes` (`{ title, line, summary }` or null), `notesFor` (the marks/turns it was written from) and
  `view`. Page id = node id.
- **Making a node.** The lasso box gets a square-plus button. It takes the student's ink strokes whose points
  are all inside the loop and not already in a node; disabled when there are none. They get a new node id and a
  child page of the current page is created. The lasso closes.
- **Alive or not.** A node exists while at least one of its strokes is on its parent page, and its parent is
  alive. Erasing a stroke of a node erases all strokes with that id (one item). The page is kept in memory, so
  Undo brings it back whole. Clear page does the same for every node on it.
- **Look.** Node strokes have an underline under their bounds and a soft coral shade on hover.
- **Tap versus drag.** With any tool but Eraser and Lasso, a press on a node that moves less than a few pixels
  before release opens it. Anything longer writes (or pans) as usual. Pen taps elsewhere leave no dot, as today.
- **Breadcrumb.** Top left, after the zoom %: "Main" then each node's handwriting drawn small. Tapping a crumb
  goes there. Changing page closes the lasso, the open file (the Files panel shows the list) and the text box.
- **View per page.** The board is keyed by page id and starts from `page.view`, saving its view back on change.
- **Notes.** `/api/notes` asks Haiku 5.5 (cheap) for `{ title, line, summary }` from the page snapshot, the
  conversation and the parent's title. Written after each tutor reply and when leaving a page that changed
  since its notes. Runs in the background, lands on its own page, counts towards the spend cap.
- **Tutor request.** Adds a text block: the current page's path, the ancestors' notes in full and an index of
  every other living page (id, title, line). Tools: `read_notes(page_id)` (answered on the server from notes
  the browser sent) and `web_search_20260209` with `max_uses: 3` and `allowed_callers: ["direct"]` (so the cap is
  exact). The server loops until the reply ends (tool_use and pause_turn continue), at most 6 rounds.
- **Sources.** Structured output works with web search (tested). Citations don't attach to JSON, so `Reply`
  gains `sources: { title, url }[]`; only URLs that came back from a search are kept. The reply note shows them
  as links.
- **Teaching.** One added instruction: use the tree's notes and search to guide and check, not to hand over
  answers. `teaching.ts` itself is unchanged; the tree instructions live in `tutor-request.ts`.
- **Changes since the tutor last looked** are stored per page on the server (was one slot).
- **Context ring.** A new "Connected pages" part (path, ancestors, index). Tool reads and searches can't be
  known in advance: the panel shows what the last answer looked up and its search cost ($0.01 each).
- **Cost.** Search adds $10 per 1,000 to spend; notes calls add Haiku tokens.
