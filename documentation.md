# Intuit: what we have built

A record of the work on this repo, kept up to date as we go. Newest first within each section.
For what to do next, see `handoff.md`.

## The product

Intuit is an AI tutor on an infinite canvas. The student writes, draws and imports pictures or PDFs. They
ask by voice or text, or circle a part with the lasso. The tutor (Claude) sees a snapshot of the page,
replies out loud in a note pinned beside the writing, and draws its own marks in coral red. It teaches
Socratically: it asks and nudges instead of giving answers.

Web and desktop come first. The owner has no tablet or stylus yet, so pen pressure and touch are kept
working but not extended.

## How to run it

- `npm run dev`, then open http://localhost:3000. The first start after a fresh install sometimes stops
  with a Next.js "SecurityFatalError" (a moderate advisory on Next 16.4.2). Starting again works. Upgrading
  Next was offered and not yet chosen.
- If the browser shows stale CSS after edits: stop the dev server, `rm -rf .next`, and start again.
- The API key comes from `ANTHROPIC_API_KEY` in `~/.zshrc`.
- `TUTOR_MODEL` sets the model (default `claude-haiku-5-5`). `TUTOR_BUDGET_USD` sets the server spend cap
  (default $2), which resets when the server restarts.
- Checks: `npx tsc --noEmit`, `npm run lint`, `npm test` (`node --test src/lib/*.test.ts`), `npm run build`.
- `AGENTS.md`: this Next.js version differs from older ones. Read `node_modules/next/dist/docs/` before
  writing Next code.

## History

### 2026-12-17: Apple Pencil strokes that didn't register

Jae found that Pencil strokes on an iPad often didn't register. Simulated in Chrome (a Pencil and a resting palm
sent through DevTools), the causes were in `use-canvas.tsx`:
- **A resting hand made a pinch.** A palm is a touch. Every second pointer turned the gesture into a pinch, so a
  stroke started with the hand already down never drew, a hand landing mid-stroke threw the stroke away, and the
  page zoomed a little each time. Now the Pencil wins: a touch that arrives while it's down is ignored, and a Pencil
  landing on a resting hand takes over. The rule is `penContactAction` in `src/lib/pointer-input.ts`, taken as is
  from `feature/mobile-foundation` so the two branches share the file.
- **A Pencil tap was dropped.** A stroke needed two samples, so the dot of an i vanished. A Pencil tap with the
  pen now leaves a dot, which the eraser, undo and lasso treat like any stroke; a mouse click, or a tap with the
  highlighter, still leaves nothing.
- **Nothing saved over plain http.** Safari only has `crypto.randomUUID` on https or localhost, so on an iPad
  opening the Mac's network address every stroke threw on lift. Ids made in the browser now come from
  `createClientUuid()` (`src/lib/client-uuid.ts`, taken as is from `feature/mobile-foundation`), which falls back to
  `crypto.getRandomValues`. The server keeps `crypto.randomUUID`.
- **`next dev` over the network.** Next blocks its dev scripts for any hostname but localhost unless it is listed
  in `allowedDevOrigins`, so an iPad on `http://<Mac's address>:3001` gets a page that never starts. Use a
  production build (`next build && next start`) for iPad testing, or add the address there.
- **Cancels.** `pointercancel` and a lost pointer capture are handled apart from `pointerup`: ink already drawn
  stays, other gestures (a lasso, a picture drag, a pinch) are dropped, and a pointer that already ended is
  ignored, so a stale one can't turn every later stroke into a pinch.
- **Pinch zoomed the wrong way** when finger moves came faster than React drew (normal on an iPad): the update
  read the pinch start after later moves had replaced it. It now reads it when the move arrives.

Checked: 94 unit tests (`pointer-input.test.ts` and `client-uuid.test.ts` included), tsc and lint clean, and in
Chrome, on a production build opened over the network address (not a secure context, like the iPad), a resting
palm, a palm mid-stroke, a Pencil tap, a cancel halfway and a cancelled pinch all draw as expected (10/10), with
finger drawing, two-finger zoom and one-finger pan after the Pencil unchanged (5/5), and a dot erases, undoes and
lassoes (6/6). Not yet checked on a real
iPad. `feature/mobile-foundation` also draws the live stroke once per animation frame instead of re-rendering
React on every move (their latency work); that isn't in this change.

### 2026-12-11: server data kept per browser, and bounded by size

A security review of the pushed branch found two problems that matter once more than one person uses a server:
- **Pages mixed between people.** Page pictures and pending changes were stored under the page id alone. Every
  student's main page is `main`, so one student's tutor could be shown another's page, and anyone could overwrite
  a page's picture. Now each browser gets a random session id in an httpOnly cookie (`intuit_session`, 30 days,
  `SameSite=Lax`, `Secure` over https). `src/proxy.ts` sets it when the page loads; a route that gets a request
  without one makes one. Both stores are keyed by session and page, so `view_page` and the changes the tutor sees
  only ever come from the same browser. It isn't a login: clearing cookies starts a new session.
- **Memory could be filled.** The change store capped pages at 500 but not their size (2,000 strokes of 20,000
  points each). Both stores are now `BoundedStore`s, capped by bytes: per entry, per session and in total, plus a
  total entry count. Past a cap the least recently set entries go, the session's own first. Every route reads its
  body through `readJson` with a size limit and answers 413 past it, even when the body arrives without a length.
  A stroke in a change now has at most 5,000 points.

| Store | Per entry | Per session | Total |
|---|---|---|---|
| Changes | 2 MB | 8 MB | 64 MB, 20,000 entries |
| Pictures | 2.6 MB | 32 MB | 128 MB, 5,000 entries |

Request bodies: changes 2 MB, pictures 3 MB, notes 10 MB, tutor and context 16 MB.

Checked: 86 unit tests (new: `bounded-store`, `session`, `read-body`, and session separation in both stores),
type check, lint, build. Over HTTP on the dev server: the page sets the cookie; a change posted from one cookie
isn't visible from another; a 3.5 MB picture is refused with 413, with or without a declared length. The
production server sets the cookie on the pre-rendered page too. The live tutor test (Haiku, `view_page` from
page B to page A) still passes in the browser.

The tutor's spend cap is still one cap for the whole server, not per session.

### 2026-12-11: stage 3 finished, node connections tested end to end

**Deferred stage 3 issues fixed** (all but one):
- A tap anywhere in a node's box opens it (inside an "o", between letters), the same box the hover shade fills.
- With the Text tool, tapping a node places the open text box first, so nothing typed is lost.
- With Select, pressing a picture that overlaps a node takes the picture and doesn't also open the node.
- A node's title always comes from its handwriting, even if notes were written from its page first.
- A reply that lands on a page already left updates that page's notes at once, from its last whole-page picture.
- Hitting the spend cap partway through an answer shows the budget message.
- The server checks the page id it is sent.
- Kept as it is: undoing "Make a node" after writing on its page hides that page (undo hides; there is no redo).

**Node connections, tested without API credits.** The account still has no credits, so the app ran (production
build) against a stand-in for the Claude API that records every request and answers on cue (the scripted calls
`read_notes` or `view_page` when asked). 16 of 16 checks passed in headless Chrome: titles from handwriting, notes
written from a picture when leaving a page, the path and the full notes of the pages above, siblings in the index,
`read_notes` returning a sibling's notes, `view_page` returning its whole-page picture (checked by eye), the ring
saying what was looked at, a grandchild seeing both pages above, and an erased node leaving the index with
`read_notes` saying there is no such page. The real model's choices were checked on 2026-12-06 before credits ran
out (`read_notes`, parent notes, web search). After credits were added the same day, `view_page` was tried with the
real model too: asked from page B, it looked at page A (the ring said so) and described the right triangle with legs 3
and 4 and a question mark on the long side, then asked for a guess instead of giving 5. That reply cost $0.056.

### 2026-12-07: two-finger drag moves the page

Owner's request. On a trackpad, a two-finger drag now moves around the page (canvas and open file); a pinch still
zooms, and a mouse wheel still zooms around the pointer. Browsers send both as wheel events, so `wheelAction` in
`src/lib/view.ts` tells them apart: ctrl (a pinch) zooms; sideways movement, or Chrome/Safari's `wheelDeltaY` being
exactly −3 × `deltaY`, means a trackpad; anything else is a mouse. Once a drag is found to be a trackpad's it keeps
panning until it stops (200 ms). Touch screens already moved the page with two fingers. Tested with unit tests and
in headless Chrome; a purely vertical drag on a real trackpad depends on `wheelDeltaY` and needs trying on the owner's
Mac.

### 2026-12-06: stage 3, nodes and connected knowledge

**Design and plan**
- Short design: `docs/superpowers/specs/2026-12-06-stage-3-nodes-design.md`.
- Plan: `docs/superpowers/plans/2026-12-06-stage-3-nodes.md`.

**Built on branch `glass-ui`** (not merged or pushed yet):

| Feature | Behaviour |
|---|---|
| Make a node | Lasso handwriting, then the square-plus button in the lasso box. Only pen strokes wholly inside the loop that aren't in a node yet are used; the button is greyed out when there are none |
| Node link | The writing stays put with a coral underline, and shades on hover. A tap opens its page (with any tool but Eraser and Lasso); a drag starting on it still writes or pans |
| Node pages | Each node has its own blank page with its own undo, conversation, files and zoom/pan, kept between visits. Nodes made on a node page are its children (a tree) |
| Breadcrumb | Top left after the zoom %: "Main", then each node's handwriting drawn small. Tap a crumb to go back. Hidden on the main page. Changing page closes the lasso and any open file and clears the reply caption |
| Erasing | A node's writing is one item: erasing any stroke removes all of it, and its page (and the pages under it) disappear. Undo brings everything back, because pages are never deleted, only hidden while their writing is gone |
| Page notes | Claude Haiku 5.5 writes each page's notes (title, one line, summary) in the background: after each tutor reply, and when leaving a page that changed. A new node's title is read from its handwriting |
| Connected knowledge | The tutor always gets the path and the notes of the pages above the current one, plus an index of every other page, which it can read with a `read_notes` tool. It can search the web (`web_search_20260209`, at most 3 searches, $0.01 each) when no page covers what it needs. Sources show as links under the reply |
| Seeing other pages | When a page's notes are written, a picture of the whole page (everything on it, not just what's on screen, at most 1024px) goes to the server too. The tutor can look at any living page's picture with a `view_page` tool, for diagrams and working that notes can't carry. Pictures are only sent when it asks (about 1,000–1,500 tokens each). Notes are now written from the whole-page picture too |
| Context ring | New "Connected pages" part. The panel says what the last answer read, looked at and searched |

**Checks done**
- 60 unit tests pass. Typegen, type check, lint and build are clean.
- Walkthrough in headless Chrome in both themes: make a node, drag on it (writes), tap it (opens), make a grandchild,
  breadcrumb back, zoom kept per page, erase and undo, Eraser tap doesn't open. Stage 1 and 2 walkthroughs pass again.
- Real questions: on a child page the tutor used the parent's notes ("on your first page, legs 3 and 4 gave 5");
  asked about history, it searched once and listed three sources. That answer cost $0.10; ordinary ones $0.02–0.03.

**Security review** (automated, after the tutor commit): the per-page change store is now bounded (500 pages,
cleared changes dropped), and the tutor loop stops between rounds once the spend cap is reached. The search cap is
enforced by the API across the rounds of one answer.

**Review** (fresh reviewer on the whole branch): no critical issues, three important ones, all fixed and checked:
- A question asked just before changing page could carry the new page's picture and conversation. `ask` now reads
  its page and starts the snapshot before any wait (browser race test).
- "A pen has been used, so a finger pans" was forgotten on every page change. It now lasts the session (browser
  test with an emulated pen and finger).
- The tutor loop read replies with the SDK's `parse`, which fails on any non-JSON text a tool round can leave, losing
  a paid answer. It now reads the last text block (`src/lib/reply.ts`, tested). Checked with a real `read_notes` round.

**Deferred small issues**
1. A tutor reply that lands on a page already left refreshes that page's notes only on its next visit.
2. Hitting the spend cap partway through an answer shows "couldn't work that one out" instead of the budget message.
3. If the student writes on a new node's page before its title comes back, the title may be Haiku's guess rather than
   the handwriting.
4. The hover shade covers the node's whole box, but a tap only opens within 10px of a stroke (not inside an "o").
5. With the Text tool, tapping a node while a text box is open drops the typed text.
6. With Select, pressing a picture that overlaps a node both selects the picture and opens the node.
7. `pageId` isn't checked on the server (harmless today).
9. Page pictures live in the server's memory: after a server restart the tutor can't view a page until its notes are
   written again (it falls back to the notes). Text in pictures and snapshots uses a fallback font, as before.
8. Undoing "Make a node" after writing on its page hides that page; there is no redo.

### 2026-12-05: stage 2, files

**Design and plan**
- Short design: `docs/superpowers/specs/2026-12-05-stage-2-files-design.md`.
- Plan: `docs/superpowers/plans/2026-12-05-stage-2-files.md`.

**Built on branch `glass-ui`** (not merged or pushed yet):

| Feature | Behaviour |
|---|---|
| Files button | Under the ring, with a badge counting this page's files. Opens and collapses the Files panel |
| Files panel | Attached to the right edge of the screen (not floating), full height, about a quarter of the screen wide (owner's sketch and request). It slides in and out from the right (300 ms, no slide with reduced motion), and the ring, Files button and conversation box glide with it. A collapse icon at its top left; collapsing keeps the open file for next time. While it is open, the ring and Files button sit just left of it and the conversation box centres in the space left. It shows the list or the open file |
| Files list | "Add images or PDFs", Ctrl/⌘+V, and files dropped on the panel add to the list only. PDFs keep their first 30 pages, with a notice if cut. Rows show a thumbnail, the name, a page count and "marked". No removing |
| Open file | Tap a file to open it in the panel, with PDF pages stacked. Pen, Highlighter, Text and Eraser write on it; Select and Hand pan; Lasso is off, and holding Space does nothing. It has its own zoom, pan and undo (arrow, or Ctrl/⌘+Z and the left bar's Undo while shown). The back arrow or Escape returns to the list, and the marks are kept. Writing stays dark grey in both themes, because pages are white. The tutor never sees it |
| Drop to place | Drag a row onto the canvas, or drop a file from the computer (which also adds it to the list). It lands centred on the drop point, its top at the pointer, 40% of the screen width at the current zoom, with PDF pages stacked. It is the clean original, without file-window marks |

**Also fixed** (stage 1 deferred issues 1, 2, 3, 4 and 6): a fast picture drag keeps its last move, a
click without a drag adds no undo step, switching tools lets go of the picture, a highlight being drawn
is already under the ink, and Backspace on a focused button no longer deletes the picture.

**Checks done**
- 44 unit tests pass. Typegen, type check, lint and build are clean.
- Walkthrough in headless Chrome in both themes: paste, add, the 30-page notice, open, write, undo, Space,
  Escape, reopen, drag a row onto the canvas, and drops on the column and on the canvas. Stage 1 tools
  were checked again. One real tutor question about a circled part worked.

**Review**
- A fresh reviewer read the stage 2 changes and found one important issue and three minor ones. All are
  fixed and checked in the browser:
  - A file dropped on the open window made the browser open it, losing the page. Now it goes into the list.
  - Delete or Backspace could delete a hidden canvas picture while a file was open.
  - Releasing Space could bring Lasso back inside the window.
  - The left bar's Undo and Clear acted on the hidden canvas. Now Undo follows Ctrl/⌘+Z (the window while
    one is open), and Clear is off while a file is open.

**Owner feedback, same day**
- The file window became the right-hand Files panel above (owner sketched its size and asked for it to
  collapse). The list and the open file share it.
- The context ring's ring and label were out of line in the owner's browser: the svg was absolutely
  placed with no width. They now share one centred grid cell with fixed sizes.
- The owner then asked for the panel to be attached to the right edge (not floating) and to slide in and
  out. Both done. The owner approved stage 2 and cleared stage 3 to start (2026-12-05).

**Deferred small issues**
1. (From stage 1, issue 5) Past 40k the ring stays at 100%, and its parts count the 200-turn history, not
   the fitted one.
2. Files can't be removed from the list (as the spec says). A long list just scrolls.
3. An open file always starts at the top, fitted to the panel's width; it doesn't remember its zoom
   between opens (collapsing the panel does keep it).
4. The lasso box and tutor notes are placed against the whole screen width, so near the right edge they
   can sit under the open Files panel.

### 2026-12-05: fresh start, new look, stage 1

**Setup**
- Replaced the old project with https://github.com/MonashDeepNeuron/Intuit.git. The old folder is at
  `~/deepneuron/edtech-backup-2026-12-05`.
- Reconnected the Claude API.

**Look.** We tried light glass, dark smoky glass, and neumorphism, comparing screenshots of each in light
and dark. The owner chose **neumorphism**, with light and dark modes that follow the system setting.
The "What do you want to learn?" greeting was removed.

**Design and plan**
- Design for all three stages: `docs/superpowers/specs/2026-12-05-glass-ui-revamp-design.md`. The
  filename says glass, but the look is neumorphism.
- Stage 1 plan: `docs/superpowers/plans/2026-12-05-stage-1-canvas-tools.md`.
- The spec's "Limits" section is to be ignored (owner's instruction).

**Stage 1, built on branch `glass-ui`** (not merged or pushed yet):

| Feature | Behaviour |
|---|---|
| Left tool bar | Select, Pen, Highlighter, Text, Eraser, Lasso, Hand · Check my page · Undo, Clear page |
| Highlighter | See-through yellow, drawn under writing and over pictures |
| Text | Click, type, then Enter or click away to place. Escape or an empty box adds nothing |
| Eraser | Removes writing, highlights, text (anywhere along it) and tutor marks. Never pictures |
| Select (pictures) | Click to frame. Drag to move, drag a corner to resize (keeps shape), drag the knob to rotate. Buttons turn 90° or delete; the Delete key deletes. Dragging empty space pans. One undo step per change |
| Zoom | The wheel and pinch always zoom (since 2026-12-07 a two-finger trackpad drag pans instead). The % at top left resets to 100% |
| Panning | Hand tool, middle-button drag, one finger after a pen has been used, Select on empty space, or (since 2026-12-07) a two-finger trackpad drag |
| Undo | Button or Ctrl/⌘+Z (text boxes keep their own undo). Up to 50 steps |
| Hold Space | Lasso while held; releasing brings back the previous tool. Ignored while typing |
| Context ring (top right) | How full the next question is, out of 40,000 tokens; coral over 80%. Tap for the parts (instructions, conversation, page picture, close-up, changes), changes since the tutor last looked, and spend. Recounts 1.5 s after the page settles, after each reply, and when a part is circled. Shows "–" when counting fails |
| Files button | Round button under the ring. Stage 2 turned it into the Files panel |
| Conversation | The tutor gets the page's whole conversation: the newest 200 turns, with the oldest exchanges dropped to fit 40,000 tokens. If counting fails, the question still goes, trimmed by a rough estimate |

**Checks done**
- 34 unit tests pass, with type check and lint clean.
- Every feature was tried in headless Chrome in both themes. One real tutor question cost $0.024.

**Review**
- A fresh reviewer read the whole branch: no critical issues, four important ones, all fixed with tests:
  - Asking failed whenever counting failed.
  - The 200-turn cap blocked a long session.
  - Fitting made one count call per exchange.
  - Typed text was lost on click-away.
- An automated security review flagged that a big history could cause many count calls. The history is
  now checked and capped (`src/lib/tutor-body.ts`).

**Deferred small issues**
1. A very fast picture drag can lose its last move, because `onPointerUp` reads the render-time
   `editing`.
2. A 1px jitter while clicking a picture adds an undo step (no drag threshold).
3. The picture selection comes back after switching tools and returning to Select.
4. A highlight being drawn shows above the ink, then drops under it on release.
5. Past 40k the ring stays at 100%, and its parts count the 200-turn history, not the fitted one.
6. With a picture selected and focus on a tool button, Backspace deletes the picture.

## How the code is laid out

| Path | What it does |
|---|---|
| `src/app/page.tsx` | The screen. Holds pages (`Record<string, Page>`) and the current page (`currentId`, `currentRef` for handlers), tool, voice, asking, context counting, files, nodes (`makeNode`, `goTo`), page notes (`refreshNotes`) and the Space-lasso key |
| `src/lib/nodes.ts` | Nodes and the tree: `loopStrokes` (pen strokes inside a lasso), `withNode`, `nodeAt`, `alive`, `path`. `ROOT = "main"` |
| `src/lib/notes.ts`, `api/notes` | When notes are stale (`notesStale`); the route asks Haiku for `{ title, line, summary }` |
| `src/lib/tree-context.ts` | What the tutor gets about the tree (`treeText`) and the `read_notes` answer (`readNotes`) |
| `src/lib/page-pictures.ts`, `api/pictures` | Whole-page pictures: the area a page covers (`pageArea`), the server's per-session store, and the `view_page` answer (`viewPage`) |
| `src/lib/session.ts`, `src/proxy.ts` | The browser's session id (`intuit_session` cookie): `sessionFrom(req)`, and `json()` to answer with the cookie when it was missing. The proxy sets it on page load |
| `src/lib/bounded-store.ts` | `BoundedStore`: per-session entries capped by bytes (entry, session, total) and count; used by the change and picture stores |
| `src/lib/read-body.ts`, `src/lib/limits.ts` | `readJson(req, maxBytes)`: a route's JSON body with a size limit (413 past it); the tutor and notes body limits |
| `src/lib/spend.ts` | Spend against the cap, shared by the tutor and notes routes; searches add $0.01 |
| `src/components/breadcrumb.tsx` | The breadcrumb |
| `src/components/board.tsx` | The canvas: picture selection frame, lasso, node links, tutor notes with sources, snapshots (`rasterize`), the grid, and the zoom button with the breadcrumb beside it. Keyed by page id; starts from the page's saved view. `BoardHandle.toWorld` turns a drop point into page space |
| `src/components/use-canvas.tsx` | Gestures shared by the canvas and an open file: wheel and pinch zoom, panning, drawing, highlighting, erasing, the text box, and tap-to-follow links (`linkAt`, `onTap`), and Pencil-over-palm priority (`penContactAction` in `src/lib/pointer-input.ts`). The canvas adds picture editing and the lasso through `claim`. `onLeave` saves the view on unmount |
| `src/components/marks.tsx` | Drawing marks as SVG (`MarkView`, `MarkLayers`), node underlines (`NodeLinks`), the breadcrumb's small handwriting (`NodeGlyph`) and the text box (`TextDraft`) |
| `src/components/files-panel.tsx` | The Files panel: the list, or the open file. Rows drag with the `application/x-intuit-file` type. `PANEL_W` is its width |
| `src/components/file-view.tsx` | An open file: pages stacked 1000 units wide, its marks, its own undo |
| `src/components/tool-bar.tsx` | Left tool bar and `ToolButton` |
| `src/components/context-ring.tsx` | Ring and its panel |
| `src/lib/pages.ts` | `Page` = `parent`, marks, undo stack (`past`), conversation (`turns`), `seen` strokes, `files`, `notes`, `notesFor`, `view`. `withMarks`, `undo`; `FileItem` with its own marks and undo: `newFile`, `withFiles`, `withFileMarks`, `undoFile` |
| `src/lib/marks.ts` | Mark, point and tool types, `bounds` |
| `src/lib/view.ts` | Zoom maths: `zoomAt`, `clampK`, `zoomLabel` |
| `src/lib/geometry.ts` | Rotated picture maths: `corners`, `hitImage`, `resizeFromCorner`, `angleTo`, `turn90` |
| `src/lib/erase.ts` | What the eraser hits (`erasedBy`), text box size (`textSize`) |
| `src/lib/changes.ts`, `change-store.ts`, `api/changes` | Strokes added or erased since the tutor last looked, per session and page, posted to the server for free when the page settles |
| `src/lib/tutor-request.ts` | Builds the tutor request (`REQUEST_BASE` with the tools and the connected-knowledge instructions, `buildTutorMessages`, `Reply` schema with `sources`). Shared by `/api/tutor` and `/api/context` |
| `src/lib/tutor-body.ts` | Checks the request body (`bodyProblem`) and keeps the newest turns (`recentTurns`) |
| `src/lib/context.ts` | `CONTEXT_LIMIT = 40_000`, `fitTurns` (binary search, with an estimate fallback) |
| `src/app/api/tutor/route.ts` | Fits the conversation, then calls Claude with structured output in a loop (answers `read_notes`, continues after long searches, at most 6 rounds), keeps only sources a search returned, tracks spend |
| `src/app/api/context/route.ts` | Free token counts per part, by counting the request with and without each part |
| `src/lib/import.ts` | Images and PDFs (first 30 pages) into pictures per file (`readFiles`); `stack` lays pages top to bottom; `placePictures` puts them at a drop point, 40% of the screen width |
| `src/lib/teaching.ts` | The tutor's teaching instructions (system prompt) |
| `src/lib/voice.ts` | Speech recognition and speaking |
| `src/app/globals.css` | Neumorphism theme: colour variables for light and dark, `neu`, `neu-in`, `neu-sm` |

**Notes**
- Snapshots are rasterized without the stylesheet. Theme colours are CSS variables, and `rasterize()`
  copies `--color-ink`, `--color-tutor` and `--color-paper` onto the clone. Anything marked `data-grid`
  or `data-ui` is left out of snapshots.
- A mark's `s` is world units per screen pixel when it was made, so marks keep their on-screen size at
  any zoom.
- Async work (a tutor reply, an import) captures the page id it started on and lands there.
