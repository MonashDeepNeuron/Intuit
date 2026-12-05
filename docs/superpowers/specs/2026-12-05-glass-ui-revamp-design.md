# Intuit: neumorphism UI revamp

Date: 2026-12-05. Status: draft, awaiting approval.

## Intent

Revamp the UI of the Intuit canvas app (this repo) in a neumorphism style, and bring it up to
the screen and behaviour the owner described (written out below). The app is an AI study canvas: a
student writes by hand, a Claude tutor looks at the page and asks guiding questions, by voice or text.
The owner is responsible for canvas, stylus, voice and UI/UX.

## Goals

- Every behaviour under "The product" works.
- One consistent neumorphism look across all floating controls, in light and dark mode.
- Handwriting stays as easy to read as it is today.
- Delivered in three stages. The owner tries each before the next starts.

## Non-goals

- No saving. Reloading still loses everything.
- No accounts, mind map or links between nodes.
- No change to the teaching flow (`src/lib/teaching.ts`), the model, or the voice code, beyond what
  context counting needs. The teaching logic stays swappable and separate from canvas and voice.
- No dragging from the Files column by finger. Drag and drop uses the browser's built-in kind.

## Anti-goals

- Soft shadows that make text, ink or control edges hard to see.

## Constraints

- **Web on a laptop or desktop first** (owner's decision: no tablet or stylus to test with). Target is
  current Chrome with a mouse or trackpad; Safari should work. Existing pen and touch handling stays in
  the code, but is not tested on hardware and no new touch-only work is done.
- Next.js 16.4.2, React 19.3, Tailwind 4, `perfect-freehand`, `pdfjs-dist`, `lucide-react`. Read the
  guides in `node_modules/next/dist/docs/` before writing Next code (see `AGENTS.md`).
- Node 24. `ANTHROPIC_API_KEY` is already in the owner's environment.
- Work happens on a branch off `main`. Commit or push only when the owner asks.
- Snapshots sent to Claude are serialised SVG with no stylesheet, so mark colours and opacity must be
  SVG attributes.

## Approaches

1. **Three stages (picked).** Each stage is usable and gets feedback. The look is settled before more
   screens are built on it. Costs more round trips.
2. **One pass.** Fewer round trips, but nothing to try until the end, and a wrong visual call spreads.

## Today

`src/app/page.tsx` holds one page of state: marks, undo stack, conversation (last 8 messages), and the
strokes the tutor has seen. `src/components/board.tsx` draws the SVG canvas. It has pen, eraser, lasso,
hand, wheel-pan and ctrl+wheel zoom. The eraser removes whole marks, pictures included. Images and PDFs
go straight onto the canvas. A bottom dock holds the tools. A pill shows the demo budget.

## The look (all stages)

Neumorphism (owner's choice after comparing light and dark glass and neumorphism, 2026-12-05).

- Every surface is the page colour. Panels (tool bar, conversation box, notes, lasso box, context panel,
  breadcrumb, files column, file window frame) are raised by a light shadow top left and a dark shadow
  bottom right. Text boxes and the active tool are pressed in with the same shadows inside.
- Coral red for controls and the tutor's ink and replies. A faint grid on the page.
- Light mode: pale grey page, dark grey writing. Dark mode: charcoal page, near-white writing. The app
  follows the system setting. Snapshots sent to Claude use the current mode's colours.
- Text meets 4.5:1 contrast. Reduced-motion is respected. Touch targets are at least 44px.
- Existing fonts stay. Colours and shadows are tokens in `globals.css`.

## The product

### Screen

- **Left, vertical tool bar**, top to bottom: Select, Pen, Highlighter, Text, Eraser, Lasso, Hand,
  Check my page (eye icon), Undo, Clear page. On short screens it stays fully reachable.
- **Bottom middle, conversation box:** type and press Enter, or tap the mic and talk. The tutor answers
  aloud and its reply appears in a note beside the writing, closed with its ×. A reply that points at
  nothing shows above the box, as today. Status (listening, thinking, speaking) and errors show here.
- **Top right, context ring** (below).
- **Top left:** zoom percentage (tap for 100%), then the breadcrumb (stage 3). The − and + buttons go.
- **Right edge:** round Files button under the ring, with a number badge (stage 2).

### Moving around

- Scroll wheel zooms around the pointer; two-finger pinch zooms. This replaces wheel-to-pan, so
  two-finger scrolling on a trackpad zooms too.
- Pan with Hand, middle-button drag, one finger once a pen has been used, or by dragging an empty spot
  with Select.

### Writing

- Pen draws. Highlighter draws a see-through yellow stroke.
- Text: tap, type, Enter commits, Escape cancels. One line.
- Eraser removes writing, highlights, text, tutor marks and nodes, a whole item at a time. Never
  pictures.
- Undo: button, or Ctrl/⌘+Z.
- Clear page removes everything on the page, pictures included. Undo reverses it.
- Check my page asks the tutor to look without a question.
- Lasso circles part of the page; a small box beside the loop takes a typed or spoken question, with
  Ask and Cancel. The tutor answers beside the loop.

### Editing pictures (Select)

Tap a picture to frame it. Drag to move. Drag a corner to resize, keeping its shape. Drag the round
handle above to rotate. A ↻ button below turns it 90°. A bin button below, or the Delete key, deletes
it. Tap empty space to deselect. Each action is one undo step. Select edits pictures only.

### Context ring

- Shows how much of a 40,000-token limit the next question would use. Tapping it shows the breakdown
  (tutor instructions, conversation, page picture, circled close-up, recent changes) and the estimated
  cost so far. The "changes since the tutor last looked" count moves into this panel.
- Counted with the Claude token-counting endpoint through a server route, so the key stays server-side.
  Recounted after the page settles, not on every stroke. Before typing, the question itself is not
  counted. If counting fails or there is no key, the ring shows a dash and asking still works.
- The whole conversation of the page is sent (not just the last 8 messages). Oldest exchanges are
  dropped until the request fits 40,000. If it still does not fit, show an error and send nothing.
- The existing server spend cap (`TUTOR_BUDGET_USD`, $2) stays. Its pill is replaced by this panel.

### Files (stage 2)

- The Files button opens a column down the right edge; a panel icon at its top left closes it.
- "Add images or PDFs", or Ctrl/⌘+V, adds to the list only. PDFs: first 30 pages each, with a notice
  if cut. Each page has its own list; the badge is its count. No removing from the list.
- Tapping a file opens it in a window over the canvas, same screen. PDF pages are stacked.
  - Pen, Highlighter, Text and Eraser from the left bar work inside it. Lasso and nodes do not.
  - Zoom and pan as on the canvas.
  - Own undo: an arrow at the top of the window, or Ctrl/⌘+Z while open.
  - × or Escape closes. Marks are kept for next time.
- The tutor does not see marks made in a file window.

### Pictures on the canvas (stage 2)

Only dropping places a file on the canvas: dragged from the column, or from the computer (which also
adds it to the list). It lands where dropped, about 40% of the screen width at the current zoom. Each
PDF page is its own picture, stacked top to bottom. The dropped picture is the clean original, without marks made in the file window (builder's call).
Until stage 2, today's add, paste and drop keep
working, with a round add button where the Files button will go.

### Nodes (stage 3)

- Lasso handwriting, then tap the square-with-plus button in the lasso box. Only pen strokes fully
  inside the loop are used. The button is disabled if there are none.
- The handwriting stays put, underlined like a link, and shades on hover.
- A tap on it opens its own blank page; a drag starting there still writes. Eraser and Lasso do not
  open it.
- Each page has its own undo, conversation, files and view.
- The breadcrumb shows the handwriting of each node opened; tapping a crumb goes back to it.
- A node is one item (builder's call): erasing any of its strokes removes all of its handwriting and
  its page. Undo brings both back.
- Nodes form a tree: a node opened from a node page is its child.

### Connected knowledge (stage 3, owner's request)

The tutor on a node page draws on what the student has already built elsewhere in the tree, and on the
web when the tree doesn't have it. Example: tree Pythagoras → {Angles, Practice questions}. On Practice
questions, a question needs a² + b² = c². If the Pythagoras page has it, the tutor uses that page. If
no page has it, the tutor looks it up online.

- **Page notes:** each page keeps a short text version of what's on it (title from the node's
  handwriting, what was written, what the tutor and student established). Claude writes it from the
  page snapshot when the student leaves a page or after a tutor reply, in the background.
- **Always sent:** the notes of the current page's ancestors (its main branch, up to the root).
- **Sent when relevant:** an index of every other node (title and one line). The tutor can ask for any
  node's full notes through a tool, and decides which are relevant. This is the "RAG" part, over the
  student's own tree.
- **Web:** the Claude web search tool, at most 3 searches per question, used only when the tree's notes
  don't cover what's needed. Sources are cited in the reply note as links.
- What the tutor says is still governed by the teaching flow: it uses what it found to guide and check,
  not to hand over answers the student should work out.
- Notes, tool reads and search results count towards the 40,000-token ring. Each search costs $0.01
  plus tokens.

## How it is built

- **A page object from stage 1:** marks, undo stack, conversation, seen strokes, view, and later files.
  The app holds a set of pages and a current page id. Stage 1 has one page, so nodes do not force a
  rewrite.
- A tutor reply or file import that finishes after the user has changed page lands on the page it
  started from.
- Split `page.tsx` and `board.tsx` into focused components (tool bar, conversation box, context ring,
  selection frame, canvas gestures) as they are touched. The file window reuses the canvas drawing code.
- Pure logic (geometry of resize, rotate, lasso containment, history trimming, page operations) lives in
  `src/lib` with `node --test` tests.

## Stages

1. Neumorphism look (light and dark), new layout, Highlighter, Text, picture editing, new eraser and wheel behaviour, context
   ring, page object.
2. Files column, file window, drop-to-place.
3. Nodes and breadcrumb.

Each stage ends with `next typegen`, `tsc --noEmit`, lint, tests and build passing, and a walkthrough
of its behaviours in a real browser, including one real tutor question.

## Left to the builder

Exact colours, spacing, blur strength, icons, component boundaries, state library (plain React unless
there is a clear need), handle sizes and transition timing.
