"use client";

import { FileText, ImagePlus, Loader2, PanelRightClose, Plus } from "lucide-react";
import { useRef } from "react";
import type { Mark, Tool } from "@/lib/marks";
import type { FileItem } from "@/lib/pages";
import { FileView } from "./file-view";

// The drag type a Files row carries: the file's id. Dropped on the canvas, the file's pictures are placed.
export const FILE_DRAG = "application/x-intuit-file";
// The panel's width, shared with the page so the conversation box can move clear of it.
export const PANEL_W = "var(--files-panel-width, max(22rem, 26vw))";
// The slide in and out. The ring, Files button and conversation box move with the same timing.
export const SLIDE = "duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none";

const hasFiles = (e: React.DragEvent) => e.dataTransfer.types.includes("Files");
const iconButton =
  "grid size-11 shrink-0 cursor-pointer place-items-center rounded-2xl transition-colors duration-150 hover:text-primary [&_svg]:size-5";

// The page's files, docked down the right edge, collapsible. It shows the list, or the open file.
// Adding (button, paste, or dropping on the panel) only adds to the list. Tap a file to open it here;
// drag it onto the page to place it.
export function FilesPanel({
  shown,
  files,
  busy,
  onAdd,
  onCollapse,
  open,
  onOpen,
  onPlace,
  onBack,
  tool,
  onCommitFile,
  onUndoFile,
}: {
  shown: boolean; // collapsed, it slides out to the right and stays mounted, keeping the open file
  files: FileItem[];
  busy: boolean;
  onAdd: (files: File[]) => void;
  onCollapse: () => void;
  open: FileItem | undefined;
  onOpen: (id: string) => void;
  onPlace?: (id: string) => void;
  onBack: () => void;
  tool: Tool;
  onCommitFile: (marks: Mark[]) => void;
  onUndoFile: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const collapse = (
    <button type="button" onClick={onCollapse} aria-label="Collapse files" title="Collapse files" className={iconButton}>
      <PanelRightClose />
    </button>
  );
  return (
    <aside
      aria-label="Files"
      // Attached to the right edge of the screen, full height: raised only along its open left side.
      inert={!shown}
      aria-hidden={!shown}
      className={`neu absolute inset-y-0 right-0 z-20 flex flex-col transition-[translate,box-shadow] ${SLIDE} ${shown ? "" : "translate-x-full shadow-none"} gap-3 rounded-none border-y-0 border-r-0 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pr-[max(0.75rem,env(safe-area-inset-right))] pt-[max(0.75rem,env(safe-area-inset-top))] text-graphite`}
      style={{ width: PANEL_W }}
      // Files from the computer dropped anywhere on the panel go into the list, not onto the page beneath.
      // Every drop is accepted, so the browser never opens a dropped file in place of the app.
      onDragOver={(e) => {
        e.stopPropagation();
        e.preventDefault();
        e.dataTransfer.dropEffect = hasFiles(e) ? "copy" : "none";
      }}
      onDrop={(e) => {
        e.stopPropagation();
        e.preventDefault();
        onAdd([...e.dataTransfer.files]);
      }}
    >
      {open ? (
        <FileView key={open.id} file={open} tool={tool} onCommit={onCommitFile} onUndo={onUndoFile} onClose={onBack} collapse={collapse} shown={shown} />
      ) : (
        <>
          <header className="-mx-1 flex items-center gap-1">
            {collapse}
            <h2 className="text-base font-bold">Files</h2>
            <span className="ml-auto pr-2 text-sm text-graphite-soft tabular-nums">{files.length}</span>
          </header>

          <button
            type="button"
            onClick={() => input.current!.click()}
            disabled={busy}
            className="neu-sm flex h-12 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-2xl font-bold transition-colors duration-150 hover:text-primary disabled:cursor-wait disabled:opacity-60 [&_svg]:size-5"
          >
            {busy ? <Loader2 className="animate-spin motion-reduce:animate-none" /> : <ImagePlus />}
            {busy ? "Adding" : "Add images or PDFs"}
          </button>

          {files.length === 0 ? (
            <p className="px-2 py-4 text-center text-sm leading-relaxed text-graphite-soft text-pretty">
              {onPlace ? "No files on this page yet. Add an image or PDF." : "No files on this page yet. Add some, paste them, or drop them here. Drop one on the page to place it there."}
            </p>
          ) : (
            <ul className="-mx-1 flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-1 py-1">
              {files.map((f) => (
                <li key={f.id} className={onPlace ? "flex items-center gap-1" : undefined}>
                  <button
                    type="button"
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData(FILE_DRAG, f.id);
                      e.dataTransfer.effectAllowed = "copy";
                    }}
                    onClick={() => onOpen(f.id)}
                    title={onPlace ? "Open file" : "Open, or drag onto the page to place it"}
                    className="flex min-w-0 w-full cursor-pointer items-center gap-3 rounded-2xl p-2 text-left transition-colors duration-150 hover:bg-graphite/5"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element -- a data URL made in the browser */}
                    <img src={f.pictures[0].href} alt="" draggable={false} className="h-14 w-11 shrink-0 rounded-md bg-white object-cover object-top shadow-sm" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-bold">{f.name}</span>
                      <span className="flex items-center gap-1 text-sm text-graphite-soft [&_svg]:size-3.5">
                        {f.pdf ? (
                          <>
                            <FileText aria-hidden /> {f.pictures.length} {f.pictures.length === 1 ? "page" : "pages"}
                          </>
                        ) : (
                          "Image"
                        )}
                        {f.marks.length > 0 && <span className="ml-1">· marked</span>}
                      </span>
                    </span>
                  </button>
                  {onPlace && (
                    <button type="button" onClick={() => onPlace(f.id)} aria-label={`Place ${f.name} on canvas`} className={iconButton}>
                      <Plus aria-hidden />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      <input
        ref={input}
        type="file"
        accept="image/*,application/pdf,.pdf"
        multiple
        hidden
        onChange={(e) => {
          onAdd([...(e.target.files ?? [])]);
          e.target.value = ""; // so choosing the same file again still fires
        }}
      />
    </aside>
  );
}
