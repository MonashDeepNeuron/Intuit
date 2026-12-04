// Turns pasted, dropped or chosen files into pictures for the page: one per image, one per PDF page.
import type { Mark } from "@/components/board";

export type Picture = { href: string; w: number; h: number };

// Stacks pictures top to bottom in the middle of the visible area, each half its width, like pages laid on the desk.
export function placePictures(pictures: Picture[], area: { x0: number; y0: number; x1: number; y1: number }): Mark[] {
  const w = (area.x1 - area.x0) / 2;
  const x = (area.x0 + area.x1) / 2 - w / 2;
  let y = area.y0 + (area.y1 - area.y0) / 10;
  return pictures.map((p) => {
    const h = (w * p.h) / p.w;
    const mark: Mark = { id: crypto.randomUUID(), by: "you", kind: "image", pts: [{ x, y }, { x: x + w, y: y + h }], href: p.href, s: 1 };
    y += h + w / 20;
    return mark;
  });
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

async function pdfPictures(file: File) {
  const pdfjs = await import("pdfjs-dist"); // loaded on first use: it is large and only needed for PDFs
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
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

// notes: one plain sentence per file that was skipped or cut short, to show the student.
export async function filesToPictures(files: File[]) {
  const pictures: Picture[] = [];
  const notes: string[] = [];
  for (const file of files) {
    try {
      if (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")) {
        const { pages, total } = await pdfPictures(file);
        pictures.push(...pages);
        if (total > pages.length) notes.push(`Added the first ${pages.length} of ${total} pages of ${file.name}.`);
      } else if (file.type.startsWith("image/")) {
        pictures.push(await imagePicture(file));
      } else {
        notes.push(`${file.name} isn't an image or a PDF, so it wasn't added.`);
      }
    } catch {
      notes.push(`Couldn't open ${file.name}. It may be damaged or password-protected.`);
    }
  }
  return { pictures, notes };
}
