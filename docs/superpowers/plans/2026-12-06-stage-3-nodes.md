# Stage 3: nodes and connected knowledge — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Lassoed handwriting becomes a node (a link to its own page); pages form a tree; the tutor reads the tree's notes and the web.

**Architecture:** Ink marks carry an optional `node` id, and `pages` holds a child page under that id. Pure tree and lasso logic lives in `src/lib/nodes.ts`. The board is keyed by page id and starts from the page's saved view. `/api/notes` writes page notes with Haiku; `/api/tutor` runs a tool loop (`read_notes`, web search) over notes the browser sends.

**Tech Stack:** Next.js 16.4.2, React 19.3, `@anthropic-ai/sdk`, zod 4, `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-06-stage-3-nodes-design.md` (and the main spec's stage 3 sections).

## Global Constraints

- Read `node_modules/next/dist/docs/` before writing Next code.
- Tests import only `.ts` files with type-only or `.ts`-suffixed imports.
- Lint forbids reading/writing refs during render; sync refs in effects.
- No change to `src/lib/teaching.ts`.
- Web search: `web_search_20260209`, `max_uses: 3`, `allowed_callers: ["direct"]`; $10 per 1,000 searches added to spend.
- Notes model: `claude-haiku-5-5`.
- Touch targets ≥ 44px; light and dark themes; reduced motion respected.

## Review Focus

1. Erasing one stroke of a node, then Undo: the node and its page (marks, turns, files) come back intact.
2. A child's page is unreachable (hidden from index and breadcrumb) once its parent node is erased.
3. A tutor reply or notes call that finishes after the student changed page lands on the page it started on.
4. A pen drag that starts on a node writes; a tap opens; Eraser and Lasso never open.
5. `read_notes` with an unknown or hidden id returns a plain "no such page" result, not an error.

---

### Task 1: Tree and lasso logic

**Files:**
- Create: `src/lib/nodes.ts`, `src/lib/nodes.test.ts`
- Modify: `src/lib/marks.ts` (ink gets `node?: string`), `src/lib/pages.ts` (Page fields), `src/lib/erase.ts` (node strokes erase together)

**Interfaces — Produces:**
- `Page` gains `parent: string | null; notes: Notes | null; notesFor: unknown; view: View | null`. `type Notes = { title: string; line: string; summary: string }`. `newPage(id?, parent = null)`.
- `inLoop(p: Pt, loop: Pt[]): boolean` — even-odd ray cast.
- `loopStrokes(marks: Mark[], loop: Pt[]): string[]` — ids of `by:"you"`, `kind:"ink"` marks without `node` whose every point is in the loop.
- `withNode(marks: Mark[], ids: string[], node: string): Mark[]`.
- `nodeAt(marks: Mark[], p: Pt, radius: number): string | null` — node id of the topmost node stroke within radius (point distance, same as eraser).
- `alive(pages: Record<string, Page>, id: string): boolean` — `main` is alive; else parent alive and parent's marks contain a stroke with `node === id`.
- `path(pages, id): string[]` — ids from root to `id`.
- `erasedBy` returns every stroke id sharing a `node` with any hit stroke.

- [ ] **Step 1: Tests** in `nodes.test.ts`: `inLoop` inside/outside a square; `loopStrokes` takes the fully inside stroke, skips a half-inside stroke, a highlight, a tutor mark and an already-node stroke; `withNode` tags only listed ids; `nodeAt` finds node stroke, null on plain ink; `alive` false after the node's strokes are removed from the parent, false for a grandchild whose parent died, true again after `undo`; `path` gives `["main","a","b"]`; `erasedBy` on one of two `node:"n"` strokes returns both ids. Add to `pages.test.ts`: `newPage("a","main").parent === "main"`.
- [ ] **Step 2:** `npm test` → new tests fail.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** `npm test` → all pass; `npx tsc --noEmit` clean.
- [ ] **Step 5:** Commit.

### Task 2: Nodes on the canvas, navigation, breadcrumb, view per page

**Files:**
- Modify: `src/components/use-canvas.tsx`, `src/components/board.tsx`, `src/components/marks.tsx`, `src/app/page.tsx`
- Create: `src/components/breadcrumb.tsx`

**Interfaces — Consumes:** Task 1. **Produces:** `Board` props `initialView?: View`, `onView(v: View)`, `onOpenNode(id: string)`; `LassoAsk` prop `onNode?: () => void` (undefined = disabled).

- [ ] **Step 1:** `useCanvas({ ..., initialView, onView, onTap })`: view starts at `initialView`; `onView` called from an effect when view changes. In `onPointerDown`, if `onTap` and tool is not eraser/lasso and the press is on a node (`nodeAt`, radius `10 / k`), remember it; on up, if the pointer moved < 4 screen px, cancel the live stroke/pan and call `onTap(node)`.
- [ ] **Step 2:** `MarkLayers` draws, per node id on the page, a `<g data-node>` underline (path 2px screen under the group's bounds, ink colour) and a transparent hit rect that shades coral on hover (`fill-primary/10` via CSS `:hover`), cursor pointer. The shade rect is `data-ui` so snapshots skip it; the underline stays.
- [ ] **Step 3:** `page.tsx`: `currentId` state; `goTo(id)` saves nothing extra (view is saved continuously), clears lasso, closes open file, triggers leave-notes (Task 3 hook, stubbed as no-op now). `makeNode()` from the lasso: `id = crypto.randomUUID()`, commit `withNode`, add `newPage(id, currentId)`, close lasso. `<Board key={currentId} initialView={page.view ?? undefined} onView={(v) => updatePage(currentId, p => ({...p, view: v}))} onOpenNode={goTo} />`. `pages` updates for view must not add undo steps.
- [ ] **Step 4:** `Breadcrumb({ pages, path, onGo })` beside the zoom button (top left, `left: 5.5rem`): "Main" then each node drawn as a small SVG (its strokes scaled to 28px tall, max 120px wide) with `aria-label` from `notes?.title ?? "Untitled node"`, chevrons between; the last crumb is `aria-current="page"`. Hidden on the main page.
- [ ] **Step 5:** `npx tsc --noEmit && npm run lint && npm test`; browser check: make node, open it, write, go back, view kept on each page, erase → node gone, undo → back with its page.
- [ ] **Step 6:** Commit.

### Task 3: Page notes

**Files:**
- Create: `src/app/api/notes/route.ts`, `src/lib/notes.ts`, `src/lib/notes.test.ts`
- Modify: `src/app/page.tsx`, `src/lib/spend.ts` (new: shared spend tracker moved from tutor route)

**Interfaces — Produces:** `POST /api/notes { image, history, parentTitle } → { notes: Notes, spend }`. `notesStale(p: Page): boolean` — true when `p.notesFor` isn't `{marks: p.marks, turns: p.turns}` by identity and the page has any marks or turns. `spend.ts`: `charge(usd)`, `over()`, `spendInfo(turnUsd)`.

- [ ] **Step 1:** Test `notesStale`: fresh empty page false; after marks change true; after recording `notesFor` false.
- [ ] **Step 2:** Fail, implement, pass.
- [ ] **Step 3:** Route: `client.messages.parse` with Haiku, zod `{ title, line, summary }`, system: "Write study notes for one page of a student's canvas... title = the node's handwriting as text (or the main topic for the root), line ≤ 15 words, summary ≤ 120 words of what was written and what the student and tutor established." Snapshot is captured with `board.snapshot()` on the current page only.
- [ ] **Step 4:** Client: after each tutor reply and on `goTo` away from a stale page, capture snapshot, then post; result lands with `updatePage(startedId, …)`, setting `notes` and `notesFor`. Failures are silent.
- [ ] **Step 5:** Checks; commit.

### Task 4: Tutor with the tree and the web

**Files:**
- Modify: `src/lib/tutor-body.ts`, `src/lib/tutor-request.ts`, `src/app/api/tutor/route.ts`, `src/app/api/context/route.ts`, `src/lib/change-store.ts`, `src/app/api/changes/route.ts`, `src/components/context-ring.tsx`, `src/components/board.tsx` (note sources), `src/app/page.tsx`
- Test: `src/lib/tree-context.test.ts`, `src/lib/tree-context.ts`

**Interfaces — Produces:**
- `TutorBody` gains `pageId: string` and `tree: TreeNode[]` where `TreeNode = { id; parent: string | null; title: string; line: string; summary: string }` (living pages with notes, plus the current page). `bodyProblem` caps tree at 500 entries and 400k chars.
- `treeText(tree, pageId): string | null` — "You are on: Main › A › B", then ancestors' full notes, then "Other pages (read with read_notes):" with `id — title: line`. Null when the tree has only the current page and no ancestors.
- `readNotes(tree, id): string` — the page's title and summary, or `No page with id "x".`
- `Reply` gains `sources: { title, url }[]`.
- Change store: `getChange(pageId)`, `setChange(pageId, c)`; `/api/changes` body gains `pageId`.
- Context count parts gain `tree`.

- [ ] **Step 1:** Tests for `treeText` (path order, ancestors in full, siblings in index, current page excluded from index, null when alone) and `readNotes` (known, unknown).
- [ ] **Step 2:** Fail, implement, pass.
- [ ] **Step 3:** `buildTutorMessages` adds the tree text block before the page image (part `tree` in `Include`). `REQUEST_BASE` gains `tools: [read_notes, web_search]` and appends to the system prompt: use ancestors' notes first, read other pages when relevant, search only when no page covers it (≤3), put each search source used in `sources`, and still guide rather than hand over answers.
- [ ] **Step 4:** Tutor route: loop up to 6 rounds on `messages.parse`; on `tool_use` answer every `read_notes` with `readNotes`; on `pause_turn` resend; sum usage and `server_tool_use.web_search_requests` across rounds; charge tokens + $0.01/search; keep only `sources` whose URL appeared in a `web_search_tool_result`. Response adds `looked: { pages: string[]; searches: number }`.
- [ ] **Step 5:** Context ring adds "Connected pages" part and a "Last answer read N pages, searched M times" line. Reply note shows sources as links (`target=_blank rel=noreferrer`), stored on the note mark as `sources`.
- [ ] **Step 6:** Checks; one real question on a child page that needs a parent's notes, and one that needs a search; commit.

### Task 5: Docs and walkthrough

- [ ] Walk every stage 3 behaviour in headless Chrome in both themes; re-check stage 1/2 basics.
- [ ] Update `documentation.md` (stage 3 history, layout table) and `handoff.md`; `npm run build`; commit.
