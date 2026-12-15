import { Profiler, useEffect, useRef } from "react";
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

const root = createRoot(document.getElementById("root")!);
if (process.env.NODE_ENV === "development" && new URLSearchParams(location.search).get("inkDiagnostics") === "1") {
  void import("./drawing-diagnostics").then(({ installDrawingDiagnostics }) => installDrawingDiagnostics());
  root.render(
    <Profiler id="canvas" onRender={(_, phase, actualDuration, baseDuration, startTime, commitTime) =>
      window.__INTUIT_DRAWING_TRACE__?.("react", { phase, actualDuration, baseDuration, startTime, commitTime })
    }>
      <MobileApp />
    </Profiler>,
  );
} else {
  root.render(<MobileApp />);
}
