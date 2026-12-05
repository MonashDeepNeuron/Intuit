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
- `TUTOR_MODEL` sets the model (default `claude-opus-5-5`). `TUTOR_BUDGET_USD` sets the server spend cap
  (default $2), which resets when the server restarts.
- Checks: `npx tsc --noEmit`, `npm run lint`, `npm test` (`node --test src/lib/*.test.ts`), `npm run build`.
- `AGENTS.md`: this Next.js version differs from older ones. Read `node_modules/next/dist/docs/` before
  writing Next code.

## History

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
| Zoom | The wheel and pinch always zoom. The % at top left resets to 100% |
| Panning | Hand tool, middle-button drag, one finger after a pen has been used, or Select on empty space |
| Undo | Button or Ctrl/⌘+Z (text boxes keep their own undo). Up to 50 steps |
| Hold Space | Lasso while held; releasing brings back the previous tool. Ignored while typing |
| Context ring (top right) | How full the next question is, out of 40,000 tokens; coral over 80%. Tap for the parts (instructions, conversation, page picture, close-up, changes), changes since the tutor last looked, and spend. Recounts 1.5 s after the page settles, after each reply, and when a part is circled. Shows "–" when counting fails |
| Files button | Round button under the ring. For now it still adds straight onto the canvas (stage 2 changes this) |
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
| `src/app/page.tsx` | The screen. Holds pages (`Record<string, Page>`, current id `"main"`), tool, voice, asking, context counting, files, and the Space-lasso key |
| `src/components/board.tsx` | The canvas: rendering marks in layers (pictures, highlights, writing), pointer gestures, zoom and pan, text box, picture selection frame, snapshots (`rasterize`), notes |
| `src/components/tool-bar.tsx` | Left tool bar and `ToolButton` |
| `src/components/context-ring.tsx` | Ring and its panel |
| `src/lib/pages.ts` | `Page` = marks, undo stack (`past`), conversation (`turns`), `seen` strokes. `withMarks`, `undo` |
| `src/lib/geometry.ts` | Rotated picture maths: `corners`, `hitImage`, `resizeFromCorner`, `angleTo`, `turn90` |
| `src/lib/erase.ts` | What the eraser hits (`erasedBy`), text box size (`textSize`) |
| `src/lib/changes.ts`, `change-store.ts`, `api/changes` | Strokes added or erased since the tutor last looked, posted to the server for free when the page settles |
| `src/lib/tutor-request.ts` | Builds the tutor request (`REQUEST_BASE`, `buildTutorMessages`, `Reply` schema). Shared by `/api/tutor` and `/api/context` |
| `src/lib/tutor-body.ts` | Checks the request body (`bodyProblem`) and keeps the newest turns (`recentTurns`) |
| `src/lib/context.ts` | `CONTEXT_LIMIT = 40_000`, `fitTurns` (binary search, with an estimate fallback) |
| `src/app/api/tutor/route.ts` | Fits the conversation, calls Claude with structured output, tracks spend |
| `src/app/api/context/route.ts` | Free token counts per part, by counting the request with and without each part |
| `src/lib/import.ts` | Images and PDFs (first 30 pages) into pictures; `placePictures` stacks them at half the screen width |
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
