# Stage 2: files — short design

Date: 2026-12-05. Status: approved by the owner. Extends the main spec
(`2026-12-05-glass-ui-revamp-design.md`, sections "Files (stage 2)" and "Pictures on the canvas (stage 2)"),
which stays the source of truth for behaviour.

## Intent

Imported files stop landing straight on the canvas. They go into a per-page list (Files column), can be
studied and marked privately in a file window, and only reach the canvas when dropped there, as a clean copy.

## Approaches

1. **Split `board.tsx` into shared pieces (picked).** Mark rendering, view/zoom maths and the draw/erase/text
   gesture code become modules used by both `Board` and a new `FileWindow`. Meets the spec's "reuse, don't
   copy" and shrinks `board.tsx`.
2. Copy the drawing code into the file window. Rejected: the spec forbids it, and the two would drift.
3. Mount a second full `Board`. Rejected: it carries lasso, picture selection, tutor notes and snapshots
   that the file window must not have.

## Decisions (builder's calls, approved)

- **Data:** `Page.files: FileItem[]`. A `FileItem` holds id, name, its page pictures, the marks made in its
  window (world space of the stacked pages), and its own undo history (`past`, same 50-step limit).
- **File window:** a large raised panel over the canvas, leaving the left tool bar and the Files column
  visible. Pen, Highlighter, Text and Eraser draw. Select and Hand pan. Lasso is disabled while it is open.
  Own zoom/pan (wheel, pinch, middle drag) and own undo arrow; Ctrl/⌘+Z undoes the window while open.
  × or Escape closes. Marks are kept on the `FileItem`.
- **Column:** a row per file with a thumbnail, name and, for PDFs, a page count. Rows are draggable with
  native HTML drag and drop (`dataTransfer` carries the file id).
- **Drops:** from the computer onto the canvas: add to the list and place. Onto the column: list only.
  From a column row onto the canvas: place only. Placed pictures are about 40% of the screen width at the
  current zoom, centred horizontally on the drop point with the first page's top at it, PDF pages stacked.
- **Paste and the add button** add to the list only. Cut PDFs show the existing notice.
- The tutor never sees file-window marks (they are not in `Page.marks`, and the window is not in the snapshot).
