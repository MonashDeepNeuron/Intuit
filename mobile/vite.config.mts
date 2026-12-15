import { cpSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

const local = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const pdfjs = local("../node_modules/pdfjs-dist");
const publicDir = local("../node_modules/.cache/intuit-mobile-public");

// PDF.js resolves these resources by name at runtime. Serve the same local files in development and the native bundle.
const offlinePdfAssets = {
  name: "intuit-offline-pdf-assets",
  configResolved() {
    const target = resolve(publicDir, "pdfjs");
    mkdirSync(target, { recursive: true });
    for (const folder of ["cmaps", "iccs", "standard_fonts", "wasm"]) {
      cpSync(resolve(pdfjs, folder), resolve(target, folder), { recursive: true });
    }
  },
};

export default defineConfig({
  root: local("."),
  base: "./",
  publicDir,
  plugins: [tailwindcss(), offlinePdfAssets],
  resolve: {
    alias: [
      { find: "@", replacement: local("../src") },
      { find: /^pdfjs-dist$/, replacement: resolve(pdfjs, "legacy/build/pdf.mjs") },
      { find: "pdfjs-dist/build/pdf.worker.min.mjs", replacement: resolve(pdfjs, "legacy/build/pdf.worker.min.mjs") },
    ],
  },
  build: {
    outDir: local("../dist-mobile"),
    emptyOutDir: true,
    target: ["safari17", "chrome119"],
  },
});
