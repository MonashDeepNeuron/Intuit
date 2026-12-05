"use client";

import { Undo2, X } from "lucide-react";
import { useEffect, useState } from "react";
import { stack } from "@/lib/import";
import type { Mark, Tool } from "@/lib/marks";
import type { FileItem } from "@/lib/pages";
import { CURSOR, Grid, ZoomButton } from "./board";
import { MarkLayers } from "./marks";
import { useCanvas } from "./use-canvas";

// World width of a file's pages in the window. Marks are stored in this space.
const PAGE_W = 1000;
const MARGIN = 24; // screen px around the pages when the window opens

// A file opened over the canvas. Pen, Highlighter, Text and Eraser mark it; Select and Hand pan. Its marks
// are its own (own undo, kept for next time) and the tutor never sees them.
export function FileWindow({
  file,
  tool,
  onCommit,
  onUndo,
  onClose,
  onAdd,
  inset,
}: {
  file: FileItem;
  tool: Tool;
  onCommit: (marks: Mark[]) => void;
  onUndo: () => void;
  onClose: () => void;
  onAdd: (files: File[]) => void; // files dropped on the window go into the list, like the column
  inset: { left: string; right: string };
}) {
  const canvas = useCanvas({ tool, marks: file.marks, onCommit });
  const { svgRef, view, size } = canvas;
  const pages = stack(file.pictures, 0, 0, PAGE_W);

  // Open fitted to the window's width, at the top of the first page.
  const [fitted, setFitted] = useState(false);
  if (!fitted && size.w > 0) {
    setFitted(true);
    const k = Math.max(0.05, (size.w - 2 * MARGIN) / PAGE_W);
    canvas.setView({ k, x: MARGIN, y: MARGIN });
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !(e.target as HTMLElement).closest("input, textarea")) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const iconButton =
    "grid size-11 shrink-0 cursor-pointer place-items-center rounded-2xl transition-colors duration-150 hover:text-primary disabled:cursor-not-allowed disabled:opacity-40 [&_svg]:size-5";

  return (
    <section
      role="dialog"
      aria-label={file.name}
      className="neu absolute bottom-28 top-[max(1rem,env(safe-area-inset-top))] z-10 flex flex-col overflow-hidden rounded-3xl text-graphite"
      style={inset}
      // Nothing is dropped through the window onto the page behind it. Files from the computer go into the
      // list; every drop is accepted, so the browser never opens a dropped file in place of the app.
      onDragOver={(e) => {
        e.stopPropagation();
        e.preventDefault();
        e.dataTransfer.dropEffect = e.dataTransfer.types.includes("Files") ? "copy" : "none";
      }}
      onDrop={(e) => {
        e.stopPropagation();
        e.preventDefault();
        onAdd([...e.dataTransfer.files]);
      }}
    >
      <header className="flex items-center gap-1 border-b border-graphite/10 p-1.5">
        <h2 className="min-w-0 flex-1 truncate px-3 font-bold">{file.name}</h2>
        <span className="sr-only">Your marks here are kept, and the tutor doesn&apos;t see them.</span>
        <button type="button" onClick={onUndo} disabled={!file.past.length} aria-label="Undo in this file (Ctrl or ⌘ + Z)" title="Undo in this file (Ctrl or ⌘ + Z)" className={iconButton}>
          <Undo2 />
        </button>
        <ZoomButton k={view.k} onReset={() => canvas.zoomBy(1 / view.k)} />
        <button type="button" onClick={onClose} aria-label="Close (Escape)" title="Close (Escape)" className={iconButton}>
          <X />
        </button>
      </header>
      {/* Files are white pages in both themes, so writing on them stays dark grey (light mode's ink). */}
      <div className="relative min-h-0 flex-1" style={{ "--color-ink": "#3b3f48", "--color-graphite": "#3b3f48" } as React.CSSProperties}>
        <svg
          ref={svgRef}
          className="absolute inset-0 h-full w-full touch-none select-none"
          style={{ cursor: tool === "lasso" ? "not-allowed" : tool === "select" ? "grab" : CURSOR[tool] }}
          {...canvas.handlers}
          role="img"
          aria-label={`${file.name}. Write on it with the pen, highlighter or text.`}
        >
          <Grid view={view} />
          <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
            {pages.map((b, i) => (
              <image
                key={i}
                href={file.pictures[i].href}
                x={b.x0}
                y={b.y0}
                width={b.x1 - b.x0}
                height={b.y1 - b.y0}
                preserveAspectRatio="none"
                style={{ filter: "drop-shadow(0 1px 3px rgb(0 0 0 / 0.18))" }}
              />
            ))}
            <MarkLayers marks={file.marks} live={canvas.liveMark} />
          </g>
        </svg>
        {canvas.textDraft}
      </div>
    </section>
  );
}
