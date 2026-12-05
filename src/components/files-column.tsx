"use client";

import { FileText, ImagePlus, Loader2, PanelRightClose } from "lucide-react";
import { useRef } from "react";
import type { FileItem } from "@/lib/pages";

// The drag type a Files row carries: the file's id. Dropped on the canvas, the file's pictures are placed.
export const FILE_DRAG = "application/x-intuit-file";

const hasFiles = (e: React.DragEvent) => e.dataTransfer.types.includes("Files");

// The page's files, down the right edge. Adding (button, paste, or dropping here) only adds to the list.
// Tap a file to open it; drag it onto the page to place it.
export function FilesColumn({
  files,
  busy,
  onAdd,
  onOpen,
  onClose,
  openId,
}: {
  files: FileItem[];
  busy: boolean;
  onAdd: (files: File[]) => void;
  onOpen: (id: string) => void;
  onClose: () => void;
  openId: string | null;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <aside
      aria-label="Files"
      className="neu absolute bottom-28 right-22 top-[max(1rem,env(safe-area-inset-top))] z-20 flex w-72 flex-col gap-3 rounded-3xl p-3 text-graphite"
      // Dropped here from the computer: into the list only, not onto the page underneath.
      onDragOver={(e) => {
        e.stopPropagation();
        if (hasFiles(e)) {
          e.preventDefault();
          e.dataTransfer.dropEffect = "copy";
        }
      }}
      onDrop={(e) => {
        e.stopPropagation();
        e.preventDefault();
        onAdd([...e.dataTransfer.files]);
      }}
    >
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close files"
          title="Close files"
          className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-2xl transition-colors duration-150 hover:text-primary [&_svg]:size-5"
        >
          <PanelRightClose />
        </button>
        <h2 className="text-base font-bold">Files</h2>
        <span className="ml-auto pr-2 text-sm text-graphite-soft tabular-nums">{files.length}</span>
      </div>

      <button
        type="button"
        onClick={() => input.current!.click()}
        disabled={busy}
        className="neu-sm flex h-12 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-2xl font-bold transition-colors duration-150 hover:text-primary disabled:cursor-wait disabled:opacity-60 [&_svg]:size-5"
      >
        {busy ? <Loader2 className="animate-spin motion-reduce:animate-none" /> : <ImagePlus />}
        {busy ? "Adding" : "Add images or PDFs"}
      </button>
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

      {files.length === 0 ? (
        <p className="px-2 py-4 text-center text-sm leading-relaxed text-graphite-soft text-pretty">
          No files on this page yet. Add some, paste them, or drop them here. Drop one on the page to place it there.
        </p>
      ) : (
        <ul className="-mx-1 flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-1 py-1">
          {files.map((f) => (
            <li key={f.id}>
              <button
                type="button"
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData(FILE_DRAG, f.id);
                  e.dataTransfer.effectAllowed = "copy";
                }}
                onClick={() => onOpen(f.id)}
                aria-current={openId === f.id}
                title="Open, or drag onto the page to place it"
                className={`flex w-full cursor-pointer items-center gap-3 rounded-2xl p-2 text-left transition-colors duration-150 hover:bg-graphite/5 ${
                  openId === f.id ? "neu-in" : ""
                }`}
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
            </li>
          ))}
        </ul>
      )}
    </aside>
  );
}
