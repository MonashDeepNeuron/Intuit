const MAX_ENTRIES = 24_000;

export function installDrawingDiagnostics() {
  if (document.getElementById("drawing-diagnostics")) return;

  const panel = document.createElement("details");
  panel.id = "drawing-diagnostics";
  panel.style.cssText = "position:fixed;z-index:2147483647;top:max(4px,env(safe-area-inset-top));right:4px;max-width:min(24rem,96vw);padding:8px;border-radius:8px;background:#17212b;color:white;font:14px system-ui,sans-serif";
  const heading = document.createElement("summary");
  heading.textContent = "Drawing diagnostics";
  const controls = document.createElement("div");
  controls.style.cssText = "display:flex;flex-wrap:wrap;gap:8px;margin:8px 0";
  const status = document.createElement("p");
  status.setAttribute("role", "status");
  const text = document.createElement("textarea");
  text.setAttribute("aria-label", "Drawing diagnostic JSON");
  text.readOnly = true;
  text.hidden = true;
  text.rows = 5;
  text.style.cssText = "width:100%;background:white;color:#17212b";
  const button = (label: string, action: () => void) => {
    const element = document.createElement("button");
    element.type = "button";
    element.textContent = label;
    element.style.cssText = "padding:6px 9px;border-radius:4px;background:white;color:#17212b";
    element.addEventListener("click", action);
    controls.append(element);
    return element;
  };

  let stopCapture: (() => void) | undefined;
  const recordButton = button("Start recording", () => {
    if (stopCapture) {
      stopCapture();
      return;
    }
    const started = performance.now();
    const events: object[] = [];
    let omitted = 0;
    const abort = new AbortController();
    const record: NonNullable<Window["__INTUIT_DRAWING_TRACE__"]> = (kind, fields = {}) => {
      if (events.length < MAX_ENTRIES) events.push({ at: performance.now() - started, kind, ...fields });
      else omitted++;
    };
    window.__INTUIT_DRAWING_TRACE__ = record;
    let frame = 0;
    let previousFrame: number | undefined;
    const onFrame = (timestamp: number) => {
      if (previousFrame !== undefined) record("frame", { intervalMs: timestamp - previousFrame });
      previousFrame = timestamp;
      frame = requestAnimationFrame(onFrame);
    };
    frame = requestAnimationFrame(onFrame);

    const isDrawingSurface = (target: EventTarget | null) =>
      target instanceof Element && !!target.closest("svg.touch-none");
    for (const event of ["gotpointercapture", "lostpointercapture"] as const) {
      window.addEventListener(event, (e) => {
        if (isDrawingSurface(e.target)) record("capture", { event, pointerId: e.pointerId, pointerType: e.pointerType });
      }, { capture: true, signal: abort.signal });
    }
    for (const event of ["pointerdown", "pointerup", "pointercancel"] as const) {
      window.addEventListener(event, (e) => {
        const canvas = isDrawingSurface(e.target);
        if (canvas || e.pointerType === "pen") {
          record("native-pointer", { event, pointerId: e.pointerId, pointerType: e.pointerType, eventTimestamp: e.timeStamp, canvas });
        }
      }, { capture: true, signal: abort.signal });
    }
    document.addEventListener("visibilitychange", () => {
      record("visibility", { visible: !document.hidden });
    }, { signal: abort.signal });
    window.addEventListener("blur", () => record("blur"), { signal: abort.signal });

    const mutations = new MutationObserver((changes) => {
      let previews = 0;
      let added = 0;
      for (const change of changes) {
        if (!isDrawingSurface(change.target)) continue;
        if (change.type === "attributes" && change.target instanceof Element &&
            change.target.getAttribute("aria-hidden") === "true" &&
            change.target.getAttribute(change.attributeName ?? "")) {
          previews++;
        }
        for (const node of change.addedNodes) {
          if (node instanceof Element && node.matches("path[d], polyline[points]")) added++;
        }
      }
      if (previews || added) record("ink-dom", { previews, added });
    });
    mutations.observe(document.getElementById("root")!, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["d", "points"],
    });

    let longTasks: PerformanceObserver | undefined;
    if (typeof PerformanceObserver !== "undefined" && PerformanceObserver.supportedEntryTypes?.includes("longtask")) {
      longTasks = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) record("long-task", { durationMs: entry.duration });
      });
      longTasks.observe({ entryTypes: ["longtask"] });
    }

    status.textContent = "Recording. Draw several letters, then tap Stop.";
    recordButton.textContent = "Stop";
    text.hidden = true;
    download.disabled = true;
    select.disabled = true;
    stopCapture = () => {
      cancelAnimationFrame(frame);
      abort.abort();
      mutations.disconnect();
      longTasks?.disconnect();
      delete window.__INTUIT_DRAWING_TRACE__;
      text.value = JSON.stringify({
        schema: 1,
        startedAt: new Date(performance.timeOrigin + started).toISOString(),
        timeOrigin: performance.timeOrigin,
        recordingOriginMs: started,
        durationMs: performance.now() - started,
        userAgent: navigator.userAgent,
        viewport: { width: innerWidth, height: innerHeight, pixelRatio: devicePixelRatio },
        secureContext: isSecureContext,
        coalescedApi: typeof PointerEvent.prototype.getCoalescedEvents === "function",
        longTaskApi: !!longTasks,
        omitted,
        events,
      }, null, 2);
      text.hidden = false;
      download.disabled = false;
      select.disabled = false;
      recordButton.textContent = "Start recording";
      status.textContent = `Saved ${events.length} entries. Use Export JSON, or select and copy the text.`;
      stopCapture = undefined;
    };
  });
  const download = button("Export JSON", () => {
    const url = URL.createObjectURL(new Blob([text.value], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "intuit-drawing-diagnostics.json";
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  });
  const select = button("Select JSON", () => {
    text.focus();
    text.select();
    text.setSelectionRange(0, text.value.length);
  });
  download.disabled = true;
  select.disabled = true;
  panel.append(heading, controls, status, text);
  document.body.append(panel);
}
