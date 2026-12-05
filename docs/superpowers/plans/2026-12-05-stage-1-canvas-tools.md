# Stage 1: canvas tools, picture editing and context ring — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stage 1 of the UI revamp: the new left tool bar with Select, Highlighter and Text, picture
editing, the new eraser and wheel behaviour, the context ring, and a page object for stage 3.

**Architecture:** Pure logic (page history, picture geometry, context fitting) goes in `src/lib` with
`node --test` tests. `board.tsx` keeps drawing and gestures, and gets a selection frame. `page.tsx`
holds one `Page` and wires the tool bar and ring components. The tutor route's request building moves
into a shared server module, so `/api/context` counts exactly what `/api/tutor` would send.

**Tech Stack:** Next.js 16.4.2, React 19.3, Tailwind 4, `@anthropic-ai/sdk` (`messages.countTokens`),
`perfect-freehand`, `lucide-react`, Node 24 `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-05-glass-ui-revamp-design.md`

## Global Constraints

- Desktop web first: current Chrome, mouse or trackpad. Keep existing pen and touch code working.
- Neumorphism tokens in `globals.css` (`neu`, `neu-in`, `neu-sm`); no raw colours in components except
  SVG mark colours that must survive snapshots.
- Snapshot colours: anything drawn in the SVG must render without the stylesheet (literal attributes
  or the theme variables `rasterize()` copies).
- Context limit is exactly 40,000 tokens. Server spend cap `TUTOR_BUDGET_USD` (default 2) stays.
- Teaching flow (`src/lib/teaching.ts`), model and voice code are not changed.
- Each task ends with `npx tsc --noEmit`, `npm run lint` and `npm test` passing, then a commit ending
  with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. A picture rotated, then resized from a corner: the opposite corner must stay put on screen.
2. Erasing over a picture with writing on top: the writing goes, the picture never does.
3. A long conversation past 40,000 tokens: oldest exchanges are dropped and the question still sends.
4. Context counting with no API key or offline: the ring shows a dash, asking still works.
5. Text tool: Escape or clicking away with an empty box adds nothing and no undo step.

---

### Task 1: Page object

**Files:**
- Create: `src/lib/pages.ts`, `src/lib/pages.test.ts`
- Modify: `src/app/page.tsx` (replace `marks`/`past`/`history`/`seen` state with one `Page`)

**Interfaces:**
- Produces:
  - `type Turn = { role: "user" | "assistant"; content: string }`
  - `type Page = { id: string; marks: Mark[]; past: Mark[][]; turns: Turn[]; seen: Map<string, Mark> }`
  - `newPage(id?: string): Page`
  - `withMarks(p: Page, marks: Mark[]): Page` — pushes `p.marks` onto `past`, keeps the last `UNDO_LIMIT = 50`
  - `undo(p: Page): Page` — returns `p` unchanged when `past` is empty

- [ ] Tests in `pages.test.ts`: `withMarks` records the previous marks; 51 commits keep 50 steps;
      `undo` restores the previous marks and shortens `past`; `undo` on a fresh page returns the same object.
- [ ] Implement `pages.ts`. In `page.tsx`, hold `const [page, setPage] = useState(newPage)` plus a
      `pageRef` mirror for async code. `ask()` captures `page.id` at the start and applies its result
      with a functional update that only touches that page. Send the page's whole `turns` (no 8-message slice).
- [ ] Verify drawing, undo, Ctrl/⌘+Z and a tutor question in the browser. Commit.

### Task 2: Wheel zoom, eraser rules, zoom label

**Files:** Modify `src/components/board.tsx`

- [ ] Wheel always zooms around the pointer: factor `Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015))`.
- [ ] Eraser never removes `kind: "image"`. It does remove ink, highlights, text and tutor marks.
- [ ] Remove the − and + buttons; the zoom label (tap for 100%) stays top left.
- [ ] Verify in the browser: wheel zooms around the pointer; erasing across a picture leaves it. Commit.

### Task 3: Highlighter and Text tools

**Files:** Modify `src/components/board.tsx`, `src/lib/changes.ts` (if types need it)

**Interfaces:**
- Produces: `type Tool = "select" | "pen" | "highlighter" | "text" | "eraser" | "lasso" | "hand"`.
  New marks: `{ by: "you"; kind: "highlight"; pts; s }` and `{ by: "you"; kind: "text"; pts: [Pt]; text: string; s }`.

- [ ] Highlighter: a polyline, stroke `#facc15`, `strokeOpacity` 0.45, width `18 * s`, round caps, as
      SVG attributes so snapshots keep it.
- [ ] Text: click places a one-line `neu-in` input at that point; Enter commits a text mark (font size
      `22 * s`, theme ink, hand font); Escape, or blur with empty text, cancels without an undo step.
- [ ] Eraser hits text by its box: from `pts[0]`, width `0.6 * fontSize * text.length`, height `fontSize`.
- [ ] Add a test to `changes.test.ts`: highlight and text marks by the student count as added changes.
- [ ] Verify both tools and erasing them in the browser. Commit.

### Task 4: Picture geometry

**Files:** Create `src/lib/geometry.ts`, `src/lib/geometry.test.ts`

**Interfaces:**
- Image marks gain optional `rot?: number` (degrees, clockwise, about the box centre).
- Produces:
  - `type Box = { x0: number; y0: number; x1: number; y1: number }`
  - `hitImage(m: ImageMark, p: Pt): boolean` — point inside the rotated box
  - `resizeFromCorner(box: Box, rot: number, corner: 0 | 1 | 2 | 3, to: Pt): Box` — keeps aspect
    ratio; the opposite corner stays fixed in world space; minimum side 16
  - `angleTo(center: Pt, p: Pt): number` — degrees, 0 when `p` is straight above `center`
  - `turn90(rot: number): number` — `(rot + 90) % 360`

- [ ] Tests: `hitImage` true at the centre and false just outside a corner after 45°; `resizeFromCorner`
      at rot 0 and rot 90 keeps the opposite corner's world position (within 1e-6) and the aspect ratio;
      `angleTo` gives 0, 90, 180 for above, right, below; `turn90(270) === 0`.
- [ ] Implement. Commit.

### Task 5: Select tool and picture editing

**Files:** Modify `src/components/board.tsx`; render images with `transform={`rotate(${rot} cx cy)`}`.

**Interfaces:** Consumes Task 4. `Board` gains `selected: string | null` state internally.

- [ ] With Select: click a picture to frame it (frame drawn rotated with the picture); drag it to move;
      drag a corner square to resize; drag the round handle above to rotate. Below the frame, a `neu`
      bar with ↻ (turn 90°) and a bin. Delete or Backspace deletes when a picture is selected and no
      text box has focus. Click empty space to deselect; dragging empty space pans.
- [ ] Each gesture is one undo step: update a live copy while dragging, `onCommit` once on pointer up.
- [ ] Verify each action and its undo in the browser. Commit.

### Task 6: Shared tutor request and context counting

**Files:**
- Create: `src/lib/tutor-request.ts` (server only), `src/lib/context.ts`, `src/lib/context.test.ts`,
  `src/app/api/context/route.ts`
- Modify: `src/app/api/tutor/route.ts`

**Interfaces:**
- Produces:
  - `CONTEXT_LIMIT = 40_000`
  - `fitTurns(turns: Turn[], count: (t: Turn[]) => Promise<number>): Promise<{ turns: Turn[]; tokens: number } | null>`
    — drops the oldest user/assistant pair until `count` ≤ limit; `null` if it still doesn't fit with none
  - `buildTutorRequest(body: TutorBody, change: Change | null): { system: string; messages: Anthropic.MessageParam[] }`
    with `TutorBody = { said; image; focus?; width; height; view; history: Turn[] }`
  - `POST /api/context` with a `TutorBody` → `{ total, limit, parts: { instructions, conversation, page, closeup, changes }, pending: Change | null }`
    or `{ error }` with status 503 when counting fails

- [ ] Tests for `fitTurns` with a fake counter: fits unchanged; drops two oldest pairs; returns null when
      even no history is over the limit.
- [ ] Tutor route uses `buildTutorRequest` and `fitTurns`; replies 413 "This page's question is too large
      to send. Clear some of the page or start a new one." when null.
- [ ] Context route: run `client.messages.countTokens` for cumulative prefixes (system; + history;
      + page image; + close-up; + changes) in parallel, and report the differences as parts.
- [ ] Verify with `curl` against the running server: the parts add up to the total. Commit.

### Task 7: Left tool bar, context ring and layout

**Files:**
- Create: `src/components/tool-bar.tsx`, `src/components/context-ring.tsx`
- Modify: `src/app/page.tsx`

- [ ] Tool bar, top to bottom: Select, Pen, Highlighter, Text, Eraser, Lasso, Hand | Check my page |
      Undo, Clear page. Icons: `MousePointer2`, `PenLine`, `Highlighter`, `Type`, `Eraser`,
      `LassoSelect`, `Hand`, `Eye`, `Undo2`, `Trash2`.
- [ ] Context ring top right: an SVG ring filled to `total / limit`, percentage in the middle, coral
      over 80%. Click opens a `neu` panel: each part's tokens, total of 40,000, "changes since the tutor
      last looked", and spend (`Last reply $x · $y of $z`). Recount 1.5 s after the page settles and after
      each reply. On error, show "–" and the panel says counting is unavailable.
- [ ] The add-files button moves under the ring on the right edge. The budget pill and status-line
      pending count go.
- [ ] Verify the whole stage in the browser with one real tutor question; screenshots in light and dark
      mode. Commit.
