# Stage 2: files column, file window, drop to place — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Files go into a per-page list shown in a right-hand column, open in a private markable window,
and reach the canvas only by dropping, as clean pictures at 40% of the screen width.

**Architecture:** `board.tsx` is split: mark types and rendering (`marks.tsx`), view maths (`lib/view.ts`)
and a shared gesture hook (`use-canvas.ts`) for zoom, pan, pinch, draw, erase and text. `Board` adds
lasso and picture selection on top; `FileWindow` uses the hook as is. File data lives on `Page.files`
with its own marks and undo. Placement maths stays in `lib/import.ts`.

**Tech Stack:** Next.js 16.4.2, React 19.3, Tailwind 4, `perfect-freehand`, `pdfjs-dist`, `lucide-react`,
native HTML drag and drop, Node 24 `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-05-glass-ui-revamp-design.md` (sections "Files (stage 2)",
"Pictures on the canvas (stage 2)") and `docs/superpowers/specs/2026-12-05-stage-2-files-design.md`.

## Global Constraints

- Desktop web first: current Chrome, mouse or trackpad. Keep existing pen and touch code working.
- Neumorphism tokens (`neu`, `neu-in`, `neu-sm`); light and dark follow the system.
- PDFs: first 30 pages, with a notice if cut. No removing files from the list.
- The tutor never sees file-window marks.
- Placed pictures: about 40% of the screen width at the current zoom; PDF pages stacked top to bottom.
- Tests import only modules whose own imports are type-only or use `.ts` extensions.
- Lint forbids reading or writing refs during render.
- Each task ends with `npx tsc --noEmit`, `npm run lint` and `npm test` passing, then a commit ending with
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. Ctrl/⌘+Z with the file window open undoes the window only; closed, it undoes the canvas.
2. Dropping a column row onto the canvas places pictures without adding a duplicate to the list.
3. Dropping a file from the computer onto the open column adds it to the list but not the canvas.
4. A file imported (or opened) on one page, then the page changes: it lands on the page it started on.
5. Hold Space while the file window is open: no lasso appears and the tool does not get stuck.

---

### Task 1: View maths out of the board

**Files:** Create `src/lib/view.ts`, `src/lib/view.test.ts`. Modify `src/components/board.tsx`.

**Interfaces — Produces:** `type View = { x: number; y: number; k: number }`,
`zoomAt(v: View, k: number, sx: number, sy: number): View`, `clampK(k: number): number`,
`zoomLabel(k: number): string` (moved unchanged).

- [ ] Tests: `zoomAt` keeps the screen point fixed (world point under (sx, sy) is the same before and
      after); `clampK(1e9) === 1e3`, `clampK(0) === 1e-3`; `zoomLabel(1) === "100%"`, `zoomLabel(0.05) === "5.0%"`.
- [ ] Move the code; board imports it. Checks pass. Commit.

### Task 2: Split marks rendering and canvas gestures

**Files:** Create `src/components/marks.tsx`, `src/components/use-canvas.ts`. Modify `board.tsx`, and
imports of `Mark`/`Pt`/`Tool` everywhere (`@/components/marks`).

**Interfaces — Produces:**
- `marks.tsx`: `Pt`, `Mark`, `TutorKind`, `Tool`, `ImageMark`, `bounds`, `INK`, `TUTOR`,
  `MarkLayers({ marks, live, override? })` (pictures, highlights, writing; the live stroke drawn inside its
  own layer — fixes deferred issue 4), `TextDraft`.
- `use-canvas.ts`: `useCanvas({ tool, marks, onCommit, claim? })` returning
  `{ svgRef, view, setView, viewRef, size, toWorld(sx, sy), live, draftEl, handlers }`. It owns wheel
  zoom, ResizeObserver, pinch, pan (Hand, Select on empty space via `claim`, middle button, touch after
  pen), draw, highlight, erase and text. `claim(e, p): boolean` lets `Board` take a pointer-down first
  (picture selection, lasso) and is given `move`/`up` callbacks for the modes it claimed.
- [ ] Board behaviour is unchanged: every stage 1 feature works in the browser.
- [ ] Fix while here: picture drag reads the latest edit from a ref (deferred 1); a press under 3 screen
      px of movement is not an edit (2); selection clears when the tool changes (3); Delete/Backspace
      ignore focus on buttons (6).
- [ ] Checks pass. Commit.

### Task 3: Placement at a drop point

**Files:** Modify `src/lib/import.ts`, `src/lib/import.test.ts`.

**Interfaces — Produces:** `stack(pictures: Picture[], x: number, y: number, w: number): Box[]` (gap w/20),
`placePictures(pictures: Picture[], at: Pt, area: Area): Mark[]` — width `0.4 * (area.x1 - area.x0)`,
centred on `at.x`, first top at `at.y`.

- [ ] Tests: area 1000 wide, drop (500, 300), picture 100×50 → pts `[{x:300,y:300},{x:700,y:500}]`;
      second picture 100×100 stacked after a 20 gap → y0 520. Replace the old half-width test.
- [ ] Implement. Commit.

### Task 4: Files on the page

**Files:** Modify `src/lib/pages.ts`, `src/lib/pages.test.ts`.

**Interfaces — Produces:** `type FileItem = { id: string; name: string; pictures: Picture[]; marks: Mark[]; past: Mark[][] }`,
`Page.files: FileItem[]`, `newFile(name, pictures): FileItem`, `withFiles(p, items): Page` (appends),
`withFileMarks(p, fileId, marks): Page` (one undo step on that file, 50-step limit),
`undoFile(p, fileId): Page`.

- [ ] Tests: `withFiles` appends and leaves `marks`/`past` alone; `withFileMarks` records the file's previous
      marks and leaves page `past` alone; `undoFile` restores; unknown id returns the same page.
- [ ] Implement; `filesToPictures` returns pictures grouped per file (`{ name, pictures }[]`). Commit.

### Task 5: Files column

**Files:** Create `src/components/files-column.tsx`. Modify `src/app/page.tsx`.

- [ ] Files button toggles the column; badge shows `page.files.length` (hidden at 0).
- [ ] Column: panel-close icon top left, "Add images or PDFs" button, rows with thumbnail, name, PDF page
      count; rows are `draggable` and set `application/x-intuit-file` = file id; click opens the window.
- [ ] Add button and Ctrl/⌘+V add to the list only. Drop on the column adds to the list only.
- [ ] Browser check. Commit.

### Task 6: File window

**Files:** Create `src/components/file-window.tsx`. Modify `page.tsx`, `tool-bar.tsx` (disabled tools).

- [ ] Panel between the tool bar and the column; pictures stacked at width 1000 via `stack`; `useCanvas` with
      the file's marks; Pen, Highlighter, Text, Eraser draw; Select and Hand pan; Lasso disabled in the bar
      and Space-lasso off while open.
- [ ] Own undo arrow; Ctrl/⌘+Z undoes the window while open; × or Escape closes; marks kept.
- [ ] Browser check. Commit.

### Task 7: Drop to place

**Files:** Modify `page.tsx`, `board.tsx` (`BoardHandle.toWorld`).

- [ ] Drop of a column row on the canvas places that file's clean pictures at the drop point.
      Drop of computer files adds to the list and places them. Each lands on the page it started on.
- [ ] Browser check. Commit.

### Task 8: Finish

- [ ] `next typegen`, `tsc --noEmit`, lint, tests, build. Browser walkthrough in both themes with one real
      tutor question. Fresh whole-branch review, one fix pass. Update `documentation.md` and `handoff.md`.
