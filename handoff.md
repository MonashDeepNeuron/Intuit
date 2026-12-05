# Handoff: next up is stage 3 (nodes)

Read this first, then `documentation.md` (what exists and where), then the design spec.

## Where things stand

- Repo `~/deepneuron/edtech` (Intuit), branch **`glass-ui`**, with stages 1 and 2 complete, reviewed, and
  approved by the owner. It
  is not merged into `main` and not pushed. Ask the owner before merging, pushing, or opening a pull request.
- Look: neumorphism, light and dark, following the system setting. Keep it.
- Web and desktop first. The owner has no tablet or pen.
- Ignore the spec's "Limits" section (owner's instruction).
- Stage 2 changed after owner feedback: files live in a panel attached to the right edge, full height,
  about a quarter of the screen wide, that slides in and out. The list and the open file share it
  (`files-panel.tsx`, `file-view.tsx`). The owner cleared stage 3 to start.
- The owner gives visual feedback with annotated screenshots. Check layout changes in real browser
  screenshots in both themes: headless Chrome once hid a layout bug the owner saw (the context ring).

## The task: stage 3

Spec: `docs/superpowers/specs/2026-12-05-glass-ui-revamp-design.md`, sections **"Nodes (stage 3)"** and
**"Connected knowledge (stage 3, owner's request)"**.

How a node is made:
- Lasso handwriting, then press a square-plus button in the lasso box. Only pen strokes fully inside the
  loop count; the button is disabled if there are none.
- The writing becomes an underlined link to its own page, with its own undo, conversation, files and view.
- A breadcrumb (top left, after the zoom %) shows where you are. Erasing the writing deletes the node,
  and undo restores it. Nodes form a tree.

What the tutor knows on a node's page:
- Page notes, written by Claude in the background.
- Ancestors are always sent.
- A node index plus a tool to read any node's notes. This works like RAG across related nodes.
- Web search, at most 3 per question, when no page has what's needed: `web_search_20260209`, $10 per
  1,000 searches.
- Citations don't work with structured outputs, so the reply format may need to change.

Where the code is ready for it:
- Pages are `Record<string, Page>` with `currentId` (fixed `"main"` today) in `src/app/page.tsx`. Each
  `Page` already has its own files.
- The Files panel reads `page.files` of the current page and shows the list or the open file. Go back to
  the list when the page changes.
- While the Files panel is open (`filesOpen`) the ring and the conversation box move left of it
  (`PANEL_W`, `SLIDE`). A breadcrumb at the top left is clear of it.
- Lasso is a `claim` in `board.tsx` (`useCanvas` in `use-canvas.tsx`). A node link needs a tap-versus-drag
  test there: a tap opens it, a drag starting on it still writes.
- `view` lives inside `useCanvas`. The spec wants a view per page, so lift it or key the board by page.

## Gotchas

- Read `node_modules/next/dist/docs/` before writing Next code (`AGENTS.md`).
- Dev server and build:
  - The first start or build may die with a Next "SecurityFatalError"; just run it again.
  - The dev overlay shows a "1 Insight" badge: that's the same Next advisory. The upgrade is still the
    owner's call.
  - For stale CSS: `pkill -f "next dev"; rm -rf .next`, then start.
  - Don't busy-wait for the server; use `curl --retry`.
- `node --test` runs `.ts` files directly, so a test can only import modules whose own imports are
  type-only or use `.ts` extensions. Mark types are in `src/lib/marks.ts` for this reason.
- Lint forbids reading or writing refs during render. Sync refs in an effect. To reset state when a prop
  changes, use the "previous value in state" pattern (see `selectTool` in `board.tsx`).
- Never run `git checkout -- .` or `git stash` as part of a test trick.
- Browser checks: a Chrome DevTools helper (`cdp.mjs`, `walk.mjs`, `regress.mjs`, `collapse.mjs`) in the session
  scratchpad, which may be gone. Rebuild one if needed: headless Chrome, `Input.dispatchMouseEvent` for
  strokes, `Emulation.setEmulatedMedia` for dark mode, `form.requestSubmit()` to submit. Drops and paste
  can be tested by dispatching `DragEvent`/`ClipboardEvent` with a `new DataTransfer()`.

## Deferred small issues

Listed at the end of the stage 2 history in `documentation.md`.
