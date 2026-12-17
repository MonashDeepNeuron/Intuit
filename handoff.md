# Handoff: stage 3 (nodes) is built, waiting for the owner to try it

Read this first, then `documentation.md` (what exists and where), then the design specs.

## Where things stand

- Repo `~/deepneuron/edtech` (Intuit), branch **`glass-ui`**. Stages 1, 2 and 3 are built. Stages 1 and 2 were
  approved by the owner; stage 3 is waiting for the owner to try it. Nothing is merged into `main` or pushed.
  Ask the owner before merging, pushing, or opening a pull request.
- Look: neumorphism, light and dark, following the system setting. Keep it.
- Web and desktop first. The owner has no tablet or pen.
- Ignore the main spec's "Limits" section (owner's instruction).
- The owner gives visual feedback with annotated screenshots. Check layout changes in real browser
  screenshots in both themes.

## Stage 3 in one paragraph

Lasso pen writing and press the square-plus button: the writing becomes a node, an underlined link to its own
page (own undo, conversation, files, view). Pages form a tree; a breadcrumb at the top left shows the path.
Erasing the writing hides the node's page, and Undo brings it back. Claude Haiku writes each page's notes in the
background. The tutor gets the notes of the pages above, an index of the rest with a `read_notes` tool, and up to
3 web searches per question, with sources shown as links. On the owner's request it can also look at a picture of
the whole of any other page (`view_page`). Details in `documentation.md`.

Credits were added on 2026-12-11 and `view_page` was then tried with the real model: from page B it looked at page A's
picture and described the triangle (legs 3 and 4, a question mark on the long side) without giving the answer away.

## What's next

1. The owner tries stage 3 and gives feedback. Fix what they find.
2. Then, if the owner wants: merge `glass-ui` into `main`, and decide on the Next.js security upgrade (Next
   16.4.2 has a known advisory; the dev server stops once on start to say so).
3. Not built yet, and not asked for: saving (reloading loses everything) and logins. The server keeps each
   browser's pictures and changes apart with a session cookie (2026-12-11); the spend cap is still one for the server.

## Gotchas

- Read `node_modules/next/dist/docs/` before writing Next code (`AGENTS.md`).
- Dev server and build:
  - The first start or build may die with a Next "SecurityFatalError"; just run it again.
  - The dev overlay shows a "1 Insight" badge: that's the same Next advisory.
  - For stale CSS (a new CSS class not applied, e.g. a node box drawn solid black): `pkill -f "next dev"; rm -rf .next`, then start.
  - Don't busy-wait for the server; use `curl --retry`.
- `node --test` runs `.ts` files directly, so a test can only import modules whose own imports are
  type-only or use `.ts` extensions.
- Lint forbids reading or writing refs during render. Sync refs in an effect.
- In `page.tsx`, handlers registered once (keys, paste) must read the page from `currentRef`, not `currentId`.
- The Board is keyed by page id. Anything that must survive a page change lives on the `Page`, not in the Board.
- Never run `git checkout -- .` or `git stash` as part of a test trick.
- Browser checks: Chrome DevTools helpers in the session scratchpad (`cdp.mjs`, `nodes.mjs`, `notes.mjs`,
  `tutor.mjs`, `regress.mjs`, `collapse.mjs`), which may be gone. Rebuild one if needed: headless Chrome,
  `Input.dispatchMouseEvent` for strokes, `Emulation.setEmulatedMedia` for dark mode, `form.requestSubmit()` to
  submit. The Hand tool's label is "Move around".
- `tutor.mjs` makes real API calls (about $0.16 a run).
- Pencil and palm checks: `Input.dispatchMouseEvent` takes `pointerType: "pen"`, and `Input.dispatchTouchEvent`
  gives touches (`pencil.mjs`, `pencil2.mjs` in the scratchpad). React's `setView(updater)` can run after later
  moves: read gesture state into a local before the updater, never inside it.

## Deferred small issues

Listed at the end of each stage's history in `documentation.md`.
