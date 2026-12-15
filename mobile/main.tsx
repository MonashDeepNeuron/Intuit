import { useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import { StudyCanvas } from "@/components/study-canvas";
import { mockTutor } from "@/lib/mock-tutor";
import type { PdfResourceUrls } from "@/lib/import";
import "../src/app/globals.css";
import "./mobile.css";

const pdfAssetRoot = new URL("./pdfjs/", document.baseURI);
const pdfResources: PdfResourceUrls = {
  cMapUrl: new URL("cmaps/", pdfAssetRoot).href,
  iccUrl: new URL("iccs/", pdfAssetRoot).href,
  standardFontDataUrl: new URL("standard_fonts/", pdfAssetRoot).href,
  wasmUrl: new URL("wasm/", pdfAssetRoot).href,
};

function MobileApp() {
  const shell = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const frame = shell.current;
    const viewport = window.visualViewport;
    if (!frame || !viewport) return;
    const resize = () => {
      // A pinch outside the drawing surface is accessibility zoom, not a keyboard resize.
      if (viewport.scale !== 1) return;
      frame.style.setProperty("--mobile-viewport-height", `${viewport.height}px`);
      frame.style.setProperty("--mobile-viewport-top", `${viewport.offsetTop}px`);
      frame.toggleAttribute("data-keyboard", document.documentElement.clientHeight - viewport.height > 120);
    };
    resize();
    viewport.addEventListener("resize", resize);
    viewport.addEventListener("scroll", resize);
    return () => {
      viewport.removeEventListener("resize", resize);
      viewport.removeEventListener("scroll", resize);
    };
  }, []);

  return (
    <div ref={shell} className="mobile-shell">
      <StudyCanvas tutor={mockTutor} mobile pdfResources={pdfResources} />
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<MobileApp />);
