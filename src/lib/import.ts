// Turns pasted, dropped or chosen files into pictures: one per image, one per PDF page.
import { createClientUuid } from "./client-uuid.ts";
import type { Box } from "@/lib/geometry";
import type { Mark, Pt } from "@/lib/marks";

export type Picture = { href: string; w: number; h: number };
export type PdfResourceUrls = {
  cMapUrl: string;
  iccUrl: string;
  standardFontDataUrl: string;
  wasmUrl: string;
};
type Area = { x0: number; y0: number; x1: number; y1: number };

// Lays pictures top to bottom at one width, from (x, y), with a gap of a twentieth of the width.
export function stack(pictures: Picture[], x: number, y: number, w: number): Box[] {
  return pictures.map((p) => {
    const h = (w * p.h) / p.w;
    const box = { x0: x, y0: y, x1: x + w, y1: y + h };
    y += h + w / 20;
    return box;
  });
}

// Pictures dropped on the canvas: 40% of the visible width, centred on the drop point, the first one's
// top at it, the rest (a PDF's pages) stacked below.
export function placePictures(pictures: Picture[], at: Pt, area: Area): Mark[] {
  const w = 0.4 * (area.x1 - area.x0);
  return stack(pictures, at.x - w / 2, at.y, w).map((b, i) => ({
    id: createClientUuid(),
    by: "you",
    kind: "image",
    pts: [{ x: b.x0, y: b.y0 }, { x: b.x1, y: b.y1 }],
    href: pictures[i].href,
    s: 1,
  }));
}

const MAX_SIDE = 1600; // px: text in a page stays readable, and the page stays light enough to snapshot
const MAX_PDF_PAGES = 30;

// JPEG on white: transparent areas would show as white on the paper anyway, and JPEG keeps photos small.
function toPicture(src: CanvasImageSource, w: number, h: number): Picture {
  const s = Math.min(1, MAX_SIDE / Math.max(w, h));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(w * s);
  canvas.height = Math.round(h * s);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(src, 0, 0, canvas.width, canvas.height);
  return { href: canvas.toDataURL("image/jpeg", 0.9), w: canvas.width, h: canvas.height };
}

async function imagePicture(file: File) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return toPicture(img, img.naturalWidth, img.naturalHeight);
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function pdfPictures(file: File, resources?: PdfResourceUrls) {
  const pdfjs = await import("pdfjs-dist"); // loaded on first use: it is large and only needed for PDFs
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), ...resources });
  try {
    const doc = await task.promise;
    const pages: Picture[] = [];
    for (let n = 1; n <= Math.min(doc.numPages, MAX_PDF_PAGES); n++) {
      const page = await doc.getPage(n);
      const { width, height } = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: MAX_SIDE / Math.max(width, height) });
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      await page.render({ canvas, viewport }).promise;
      pages.push(toPicture(canvas, canvas.width, canvas.height));
    }
    return { pages, total: doc.numPages };
  } finally {
    await task.destroy(); // frees the worker's copy of the file
  }
}

// files: what could be read, one entry per file. notes: one plain sentence per file that was skipped or
// cut short, to show the student.
export async function readFiles(files: File[], pdfResources?: PdfResourceUrls) {
  const read: { name: string; pdf: boolean; pictures: Picture[] }[] = [];
  const notes: string[] = [];
  for (const file of files) {
    try {
      if (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")) {
        const { pages, total } = await pdfPictures(file, pdfResources);
        if (pages.length) read.push({ name: file.name, pdf: true, pictures: pages });
        if (total > pages.length) notes.push(`Added the first ${pages.length} of ${total} pages of ${file.name}.`);
      } else if (file.type.startsWith("image/")) {
        read.push({ name: file.name, pdf: false, pictures: [await imagePicture(file)] });
      } else {
        notes.push(`${file.name} isn't an image or a PDF, so it wasn't added.`);
      }
    } catch {
      notes.push(`Couldn't open ${file.name}. It may be damaged or password-protected.`);
    }
  }
  return { files: read, notes };
}
