# Handoff: next up is stage 2 (files)

Read this first, then `documentation.md` (what exists and where), then the design spec.

## Where things stand

- Repo `~/deepneuron/edtech` (Intuit), branch **`glass-ui`**, with stage 1 complete and reviewed. It is
  not merged into `main` and not pushed. Ask the owner before merging, pushing, or opening a pull request.
- Look: neumorphism, light and dark, following the system setting. Keep it. The owner chose it after
  comparing it with glass.
- Web and desktop first. The owner has no tablet or pen.
- Ignore the spec's "Limits" section (owner's instruction).

## The task: stage 2

Spec: `docs/superpowers/specs/2026-12-05-glass-ui-revamp-design.md`, sections **"Files (stage 2)"** and
**"Pictures on the canvas (stage 2)"**. In short:

1. **Files column.**
   - The round Files button (right edge, under the context ring; today it is `FileUp` in `page.tsx`)
     opens a column down the right edge. It gets a badge with the count of this page's files. A panel
     icon at the column's top left closes it.
   - "Add images or PDFs" and Ctrl/⌘+V add to the **list only**, not the canvas. PDFs keep their first
     30 pages, with a notice if cut.
   - Each page has its own list: put `files` on the `Page` object in `src/lib/pages.ts`. There's no
     removing from the list.
2. **File window.**
   - Tapping a file opens it in a window over the canvas; PDF pages are stacked.
   - Pen, Highlighter, Text and Eraser work inside it. Lasso and nodes don't.
   - It has its own zoom and pan, and its own undo: an arrow in the window, or Ctrl/⌘+Z while open.
   - × or Escape closes it, and marks are kept for next time.
   - The tutor does not see file-window marks.
   - Reuse the canvas drawing code from `board.tsx` instead of copying it. The spec suggests splitting
     focused pieces out of `board.tsx` as you touch it.
3. **Drop to place.**
   - Only dropping puts a file on the canvas: dragged from the column, or from the computer, which also
     adds it to the list.
   - It lands where dropped, about **40% of the screen width** at the current zoom. Each PDF page is its
     own picture, stacked top to bottom.
   - The dropped picture is the clean original, without file-window marks.
   - Use the browser's built-in drag and drop.
   - Today `placePictures` (`src/lib/import.ts`) centres pictures at half the width. It needs a drop
     point and 40%.

The way stage 1 was run: brainstorm only what's still open, then write a plan to
`docs/superpowers/plans/` with TDD tasks and a Review Focus list. Execute it task by task. Finish with a
fresh whole-branch review and one fix pass. Each stage ends with `next typegen`, `tsc --noEmit`, lint,
tests, build, and a walkthrough in a real browser that includes one real tutor question (about 2–3
cents).

## After stage 2: stage 3 (nodes)

Spec sections "Nodes (stage 3)" and "Connected knowledge (stage 3, owner's request)".

How a node is made:
- Lasso handwriting, then press a square-plus button. The writing becomes an underlined link to its own
  page, with its own undo, conversation and files.
- A breadcrumb shows where you are. Erasing the writing deletes the node, and undo restores it.

What the tutor knows on a node's page:
- Page notes.
- Ancestors are always sent.
- A node index plus a tool to read any node's notes. This works like RAG across related nodes.
- Web search, at most 3 per question, when no page has what's needed: `web_search_20260209`, $10 per
  1,000 searches.
- Citations don't work with structured outputs, so the reply format may need to change.

The page object (`pages: Record<string, Page>`, `currentId`) is already in place for this. The owner may
want nodes before files. Ask if unsure.

## Gotchas

- Read `node_modules/next/dist/docs/` before writing Next code (`AGENTS.md`).
- Dev server:
  - The first start may die with a Next "SecurityFatalError"; just start it again.
  - For stale CSS: `pkill -f "next dev"; rm -rf .next`, then start.
  - Don't busy-wait for the server; use `curl --retry`.
- `node --test` runs `.ts` files directly, so a test can only import modules whose own imports are
  type-only or use `.ts` extensions. That's why `tutor-body.ts` is separate from `tutor-request.ts`.
- Lint forbids reading or writing refs during render. Sync refs in an effect.
- Never run `git checkout -- .` or `git stash` as part of a test trick. It wiped uncommitted work once in
  stage 1.
- Browser checks used a small Chrome DevTools helper (`cdp.mjs`) in a session scratchpad that may be
  gone. Rebuild one if needed: headless Chrome, `Input.dispatchMouseEvent` for strokes, and
  `Emulation.setEmulatedMedia` for dark mode. Pressing Enter via CDP doesn't submit forms; call
  `form.requestSubmit()`.

## Deferred small issues from stage 1

They're listed at the end of the stage 1 history in `documentation.md`. Fix any that the stage 2 work
touches, such as the selection state in `board.tsx`.
