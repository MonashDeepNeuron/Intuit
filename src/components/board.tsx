"use client";

import { RotateCw, Trash2, X } from "lucide-react";
import { forwardRef, useEffect, useId, useImperativeHandle, useRef, useState } from "react";
import { type Box, angleTo, centre, corners, hitImage, resizeFromCorner, turn90 } from "@/lib/geometry";
import { type ImageMark, type Mark, type Pt, type Source, type Tool, bounds } from "@/lib/marks";
import { nodeAt } from "@/lib/nodes";
import { type Picture, pageArea } from "@/lib/page-pictures";
import { type View, zoomLabel } from "@/lib/view";
import { LINK_PAD, MarkLayers, NodeLinks, TUTOR } from "./marks";
import { type Claim, useCanvas } from "./use-canvas";

const boxOf = (m: ImageMark): Box => bounds(m.pts);
const withBox = (m: ImageMark, b: Box, rot: number): ImageMark => ({ ...m, pts: [{ x: b.x0, y: b.y0 }, { x: b.x1, y: b.y1 }], rot });
// view: image pixels = world * k + (x, y).
export type Snapshot = {
  image: string;
  focus?: string;
  focusPoint?: Pt;
  width: number;
  height: number;
  unit: number;
  toWorld: (p: Pt) => Pt;
  view: { k: number; x: number; y: number };
};
export type BoardHandle = {
  snapshot: (focus?: Pt[] | null, includeImages?: boolean) => Promise<Snapshot>;
  pagePicture: () => Promise<Picture | null>; // everything on the page, wherever it is; null when empty
  visible: () => { x0: number; y0: number; x1: number; y1: number }; // the world area on screen
  toWorld: (clientX: number, clientY: number) => Pt; // a point in the window, such as a drop
};

const THEME_VARS = ["--color-ink", "--color-tutor", "--color-primary", "--font-hand", "--font-shantell"];
const LASSO = "#d97a1e";
const SNAPSHOT_MAX = 1024;
// Lucide's "pencil" icon (ISC licence), filled white so it shows over ink. The hotspot (2, 22) is its tip.
const PENCIL_CURSOR = `url("data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="white" stroke="#111113" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/><path d="m15 5 4 4"/></svg>`,
)}") 2 22, crosshair`;
const CROP_MAX = 640;
// A press that moves less than this many screen pixels is a click, not a drag: no undo step.
const DRAG_SLOP = 3;
export const CURSOR: Record<Tool, string> = {
  select: "default",
  pen: PENCIL_CURSOR,
  highlighter: "crosshair",
  text: "text",
  eraser: "cell",
  lasso: "crosshair",
  hand: "grab",
};

const avg = (a: number, b: number) => (a + b) / 2;
const loopPath = (pts: Pt[]) => `M${pts.map((p) => `${p.x},${p.y}`).join(" L")} Z`;

async function rasterize(clone: SVGSVGElement, viewBox: string, w: number, h: number) {
  clone.querySelector("[data-grid]")?.remove();
  clone.querySelectorAll("[data-ui]").forEach((el) => el.remove()); // selection handles and link shades are not part of the page
  const root = getComputedStyle(document.documentElement);
  clone.setAttribute("style", THEME_VARS.map((v) => `${v}: ${root.getPropertyValue(v)}`).join("; "));
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  clone.setAttribute("viewBox", viewBox);
  clone.setAttribute("width", String(w));
  clone.setAttribute("height", String(h));
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(clone)], { type: "image/svg+xml" }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = root.getPropertyValue("--color-paper");
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    return canvas.toDataURL("image/jpeg", 0.82).split(",")[1];
  } finally {
    URL.revokeObjectURL(url);
  }
}

// The faint graph paper behind the page. Re-scales by fives: minor lines stay 20-100px apart on screen.
export function Grid({ view }: { view: { x: number; y: number; k: number } }) {
  const level = 5 ** Math.floor(Math.log(view.k) / Math.log(5));
  const minor = 20 / level;
  const t = `translate(${view.x} ${view.y}) scale(${view.k})`;
  const id = useId(); // the canvas and the file window each have a grid
  return (
    <g data-grid>
      <defs>
        <pattern id={`${id}-minor`} width={minor} height={minor} patternUnits="userSpaceOnUse" patternTransform={t}>
          <path d={`M${minor} 0H0V${minor}`} fill="none" style={{ stroke: "var(--color-grid)" }} strokeWidth={1 / view.k} />
        </pattern>
        <pattern id={`${id}-major`} width={minor * 5} height={minor * 5} patternUnits="userSpaceOnUse" patternTransform={t}>
          <path d={`M${minor * 5} 0H0V${minor * 5}`} fill="none" style={{ stroke: "var(--color-grid-major)" }} strokeWidth={1.2 / view.k} />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${id}-minor)`} />
      <rect width="100%" height="100%" fill={`url(#${id}-major)`} />
    </g>
  );
}

// The web pages a reply drew on, as links.
export function SourceLinks({ sources }: { sources?: Source[] }) {
  if (!sources?.length) return null;
  return (
    <span className="mt-1.5 flex flex-col gap-0.5 text-sm">
      <span className="text-graphite-soft">Sources</span>
      {sources.map((s) => (
        <a
          key={s.url}
          href={s.url}
          target="_blank"
          rel="noreferrer"
          className="block text-graphite underline decoration-primary/60 underline-offset-2 [overflow-wrap:anywhere] hover:text-primary"
        >
          {s.title || s.url}
        </a>
      ))}
    </span>
  );
}

// The zoom percentage; a tap goes back to 100%.
export function ZoomButton({ k, onReset, className = "" }: { k: number; onReset: () => void; className?: string }) {
  return (
    <button
      type="button"
      onClick={onReset}
      aria-label={`Zoom ${zoomLabel(k)}. Reset to 100%`}
      title="Reset zoom to 100%"
      className={`h-11 min-w-16 cursor-pointer rounded-full px-4 text-sm font-bold text-graphite-soft tabular-nums transition-colors duration-150 hover:text-primary ${className}`}
    >
      {zoomLabel(k)}
    </button>
  );
}

type Props = {
  marks: Mark[];
  tool: Tool;
  onCommit: (marks: Mark[]) => void;
  lasso: Pt[] | null;
  onLasso: (pts: Pt[] | null) => void;
  popover?: React.ReactNode;
  paused?: boolean; // a file window is open over the page: no picture selection or its keys
  initialView?: View | null; // where this page was left
  onLeave?: (view: View) => void;
  onOpenNode?: (id: string) => void;
  crumbs?: React.ReactNode; // shown after the zoom percentage
};

export const Board = forwardRef<BoardHandle, Props>(function Board(
  { marks, tool, onCommit, lasso, onLasso, popover, paused, initialView, onLeave, onOpenNode, crumbs },
  ref,
) {
  // The picture selected with Select, and its box and rotation while a drag is changing them.
  const [selectedId, setSelected] = useState<string | null>(null);
  const [selectTool, setSelectTool] = useState(tool);
  if (tool !== selectTool) {
    setSelectTool(tool);
    setSelected(null); // switching tools lets go of the picture
  }
  const [editing, setEditing] = useState<{ box: Box; rot: number } | null>(null);
  const editRef = useRef<{ box: Box; rot: number } | null>(null); // the latest edit, for the pointer-up that commits it
  const selected = tool === "select" && !paused ? marks.find((m): m is ImageMark => m.id === selectedId && m.kind === "image") : undefined;
  const [liveLasso, setLiveLasso] = useState<Pt[] | null>(null);
  const marksRef = useRef(marks);
  useEffect(() => {
    marksRef.current = marks;
  });

  const edit = (next: { box: Box; rot: number } | null) => {
    editRef.current = next;
    setEditing(next);
  };
  const editPicture = (id: string, box: Box, rot: number) =>
    onCommit(marksRef.current.map((m) => (m.id === id && m.kind === "image" ? withBox(m, box, rot) : m)));
  const deletePicture = (id: string) => {
    onCommit(marksRef.current.filter((m) => m.id !== id));
    setSelected(null);
  };

  // Select edits pictures; the lasso circles a part. Everything else is the shared canvas.
  const claim: Claim = (e, p, panning) => {
    if (tool === "select" && e.button === 0) {
      const handle = (e.target as Element).closest("[data-handle]")?.getAttribute("data-handle");
      const hit = handle && selected ? selected : [...marksRef.current].reverse().find((m): m is ImageMark => m.kind === "image" && hitImage(boxOf(m), m.rot ?? 0, p));
      if (!hit) {
        setSelected(null);
        return "pan";
      }
      setSelected(hit.id);
      const box = boxOf(hit);
      const rot = hit.rot ?? 0;
      const from = { x: e.clientX, y: e.clientY };
      let dragging = false;
      return {
        move(pts, ev) {
          const q = pts.at(-1)!;
          if (!dragging && Math.hypot(ev.clientX - from.x, ev.clientY - from.y) < DRAG_SLOP) return;
          dragging = true;
          if (handle === "rotate") edit({ box, rot: Math.round(angleTo(centre(box), q)) });
          else if (handle) edit({ box: resizeFromCorner(box, rot, Number(handle) as 0 | 1 | 2 | 3, q), rot });
          else {
            const dx = q.x - p.x;
            const dy = q.y - p.y;
            edit({ box: { x0: box.x0 + dx, y0: box.y0 + dy, x1: box.x1 + dx, y1: box.y1 + dy }, rot });
          }
        },
        up() {
          const done = editRef.current;
          if (done) editPicture(hit.id, done.box, done.rot); // one undo step per drag
          edit(null);
        },
        cancel: () => edit(null),
      };
    }
    if (tool === "lasso" && e.button === 0 && !panning) {
      const stroke = [p];
      setLiveLasso(stroke);
      return {
        move(pts) {
          stroke.push(...pts);
          setLiveLasso([...stroke]);
        },
        up() {
          const b = bounds(stroke);
          const big = Math.max(b.x1 - b.x0, b.y1 - b.y0) * canvas.viewRef.current.k > 24;
          onLasso(big ? stroke : null);
          setLiveLasso(null);
        },
        cancel: () => setLiveLasso(null),
      };
    }
    return null;
  };

  const canvas = useCanvas({
    tool,
    marks,
    onCommit,
    claim,
    initialView,
    onLeave,
    linkAt: (p) => nodeAt(marksRef.current, p, LINK_PAD / canvas.viewRef.current.k),
    onTap: onOpenNode,
  });
  const { svgRef, view, size } = canvas;

  useImperativeHandle(ref, () => ({
    async snapshot(focus, includeImages = true) {
      const svg = svgRef.current!;
      const { width: w, height: h } = svg.getBoundingClientRect();
      const scale = Math.min(1, SNAPSHOT_MAX / Math.max(w, h));
      const v = { ...canvas.viewRef.current };
      const width = Math.max(1, Math.round(w * scale));
      const height = Math.max(1, Math.round(h * scale));
      const image = includeImages ? await rasterize(svg.cloneNode(true) as SVGSVGElement, `0 0 ${w} ${h}`, width, height) : "";
      const b = focus?.length ? bounds(focus) : null;

      // Close-up of the lassoed area, rendered straight from world space so it's sharp at any zoom.
      let crop: string | undefined;
      if (b && includeImages) {
        const pad = 0.12 * Math.max(b.x1 - b.x0, b.y1 - b.y0);
        const bw = b.x1 - b.x0 + 2 * pad;
        const bh = b.y1 - b.y0 + 2 * pad;
        const s = CROP_MAX / Math.max(bw, bh, 1);
        const clone = svg.cloneNode(true) as SVGSVGElement;
        clone.querySelector("[data-world]")!.removeAttribute("transform");
        crop = await rasterize(clone, `${b.x0 - pad} ${b.y0 - pad} ${bw} ${bh}`, Math.max(1, Math.round(bw * s)), Math.max(1, Math.round(bh * s)));
      }
      return {
        image,
        focus: crop,
        focusPoint: b ? { x: (avg(b.x0, b.x1) * v.k + v.x) * scale, y: (avg(b.y0, b.y1) * v.k + v.y) * scale } : undefined,
        width,
        height,
        unit: 1 / v.k,
        toWorld: (p) => ({ x: (p.x / scale - v.x) / v.k, y: (p.y / scale - v.y) / v.k }),
        view: { k: v.k * scale, x: v.x * scale, y: v.y * scale },
      };
    },
    // The whole page, rendered from world space (like the close-up), at most SNAPSHOT_MAX px on its long side.
    async pagePicture() {
      const b = pageArea(marksRef.current);
      if (!b) return null;
      const pad = 0.04 * Math.max(b.x1 - b.x0, b.y1 - b.y0) + 24 / canvas.viewRef.current.k;
      const bw = b.x1 - b.x0 + 2 * pad;
      const bh = b.y1 - b.y0 + 2 * pad;
      const s = Math.min(SNAPSHOT_MAX / Math.max(bw, bh), 2 * canvas.viewRef.current.k); // no more than twice screen size
      const clone = svgRef.current!.cloneNode(true) as SVGSVGElement;
      clone.querySelector("[data-world]")!.removeAttribute("transform");
      const width = Math.max(1, Math.round(bw * s));
      const height = Math.max(1, Math.round(bh * s));
      return { image: await rasterize(clone, `${b.x0 - pad} ${b.y0 - pad} ${bw} ${bh}`, width, height), width, height };
    },
    visible() {
      const { width: w, height: h } = svgRef.current!.getBoundingClientRect();
      const v = canvas.viewRef.current;
      return { x0: -v.x / v.k, y0: -v.y / v.k, x1: (w - v.x) / v.k, y1: (h - v.y) / v.k };
    },
    toWorld: (x, y) => canvas.toWorld(x, y),
  }));

  // Delete or Backspace removes the selected picture; Escape lets go of it.
  useEffect(() => {
    if (!selected) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.closest("input, textarea")) return;
      if (e.key === "Delete" || (e.key === "Backspace" && !target.closest("button"))) {
        e.preventDefault();
        deletePicture(selected.id);
      } else if (e.key === "Escape") setSelected(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }); // re-subscribes each render, so it always sees the current selection

  // Pin the popover beside the lasso, above it when the conversation box would cover it.
  let popoverStyle: React.CSSProperties | undefined;
  if (lasso && popover) {
    const b = bounds(lasso);
    const left = b.x0 * view.k + view.x;
    const right = b.x1 * view.k + view.x;
    const top = b.y0 * view.k + view.y;
    const bottom = b.y1 * view.k + view.y;
    const below = bottom + 12 + 72 < size.h - 120; // clear of the conversation box
    popoverStyle = {
      left: Math.min(Math.max(avg(left, right) - 176, 88), Math.max(16, size.w - 368)), // 88: clear of the tool bar
      maxWidth: Math.max(0, size.w - 32),
      top: below ? bottom + 12 : Math.max(16, top - 12),
      transform: below || top - 12 < 88 ? undefined : "translateY(-100%)",
    };
  }

  const lassoLoop = liveLasso ?? lasso;

  // The selection frame in screen pixels: corners, the rotate knob above the top edge, and the lowest
  // point, under which the turn and delete buttons sit.
  let frame: { pts: Pt[]; topMid: Pt; knob: Pt; below: Pt } | null = null;
  if (selected) {
    const box = editing?.box ?? boxOf(selected);
    const rot = editing?.rot ?? selected.rot ?? 0;
    const pts = corners(box, rot).map((p) => ({ x: p.x * view.k + view.x, y: p.y * view.k + view.y }));
    const topMid = { x: avg(pts[0].x, pts[1].x), y: avg(pts[0].y, pts[1].y) };
    const up = { x: Math.sin((rot * Math.PI) / 180), y: -Math.cos((rot * Math.PI) / 180) };
    const knob = { x: topMid.x + up.x * 32, y: topMid.y + up.y * 32 };
    const xs = pts.map((p) => p.x);
    // Below everything, the knob included: turned upside down, the knob points down.
    frame = { pts, topMid, knob, below: { x: avg(Math.min(...xs), Math.max(...xs)), y: Math.max(knob.y + 8, ...pts.map((p) => p.y)) } };
  }

  return (
    <>
      <svg
        ref={svgRef}
        className="absolute inset-0 h-full w-full touch-none select-none"
        style={{ cursor: CURSOR[tool] }}
        {...canvas.handlers}
        role="img"
        aria-label="Shared page. Draw with a pen, mouse or finger; drag with two fingers to move around."
      >
        <defs>
          <marker id="arrowhead" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M1 1L9 5L1 9" fill="none" style={{ stroke: TUTOR }} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
          </marker>
        </defs>
        <Grid view={view} />
        <g data-world transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
          <MarkLayers
            marks={marks}
            preview={canvas.strokePreview}
            show={(m) => (editing && m.id === selectedId && m.kind === "image" ? withBox(m, editing.box, editing.rot) : m)}
          />
          <NodeLinks marks={marks} k={view.k} linkable={tool !== "eraser" && tool !== "lasso"} />
          {lassoLoop && lassoLoop.length > 1 && (
            <path
              d={loopPath(lassoLoop)}
              fill="rgb(217 122 30 / 0.07)"
              stroke={LASSO}
              strokeWidth={2 / view.k}
              strokeDasharray={`${7 / view.k} ${6 / view.k}`}
              strokeLinejoin="round"
              className="lasso-ants"
              style={{ "--ants": `${-13 / view.k}` } as React.CSSProperties}
            />
          )}
        </g>
        {frame && (
          <g data-ui>
            <polygon points={frame.pts.map((p) => `${p.x},${p.y}`).join(" ")} fill="none" className="stroke-primary" strokeWidth={1.5} />
            <line x1={frame.topMid.x} y1={frame.topMid.y} x2={frame.knob.x} y2={frame.knob.y} className="stroke-primary" strokeWidth={1.5} />
            <circle data-handle="rotate" cx={frame.knob.x} cy={frame.knob.y} r={8} className="fill-paper stroke-primary" strokeWidth={2} style={{ cursor: "grab" }}>
              <title>Drag to rotate</title>
            </circle>
            {frame.pts.map((p, i) => (
              <rect
                key={i}
                data-handle={i}
                x={p.x - 6}
                y={p.y - 6}
                width={12}
                height={12}
                rx={3}
                className="fill-paper stroke-primary"
                strokeWidth={2}
                style={{ cursor: i % 2 ? "nesw-resize" : "nwse-resize" }}
              />
            ))}
          </g>
        )}
      </svg>

      {frame && selected && !editing && (
        <div
          className="neu absolute z-10 flex -translate-x-1/2 gap-1 rounded-full p-1 text-graphite"
          style={{ left: frame.below.x, top: frame.below.y + 16 }}
        >
          <button
            type="button"
            onClick={() => editPicture(selected.id, boxOf(selected), turn90(selected.rot ?? 0))}
            aria-label="Turn the picture 90 degrees"
            title="Turn 90°"
            className="grid size-11 cursor-pointer place-items-center rounded-full transition-colors duration-150 hover:text-primary [&_svg]:size-5"
          >
            <RotateCw />
          </button>
          <button
            type="button"
            onClick={() => deletePicture(selected.id)}
            aria-label="Delete the picture"
            title="Delete (Delete key)"
            className="grid size-11 cursor-pointer place-items-center rounded-full transition-colors duration-150 hover:text-alert [&_svg]:size-5"
          >
            <Trash2 />
          </button>
        </div>
      )}

      {marks.map((m) => {
        if (m.kind !== "note") return null;
        const sx = m.pts[0].x * view.k + view.x;
        const sy = m.pts[0].y * view.k + view.y;
        const right = sx < size.w - 320; // near the right edge, open towards the left instead
        return (
          <div key={m.id} className="pointer-events-none absolute z-10" style={{ left: sx, top: sy }}>
            <span className="absolute size-2.5 -translate-1/2 rounded-full bg-tutor" />
            <div
              role="note"
              className={`neu pointer-events-auto absolute top-0 flex w-max max-w-72 -translate-y-1/2 items-start gap-1 rounded-2xl py-2 pl-4 pr-1 text-base leading-snug text-tutor text-pretty ${right ? "left-3" : "right-3"}`}
            >
              <p className="min-w-0 py-1">
                {m.text}
                <SourceLinks sources={m.by === "tutor" ? m.sources : undefined} />
              </p>
              <button
                type="button"
                onClick={() => onCommit(marks.filter((x) => x.id !== m.id))}
                aria-label="Dismiss this reply"
                className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-full text-graphite-soft transition-colors duration-150 hover:bg-graphite/5 [&_svg]:size-4"
              >
                <X />
              </button>
            </div>
          </div>
        );
      })}

      {popoverStyle && (
        <div className="absolute z-10" style={popoverStyle}>
          {popover}
        </div>
      )}

      {canvas.textDraft}

      <div className="absolute left-4 top-[max(1rem,env(safe-area-inset-top))] z-10 flex items-center gap-2">
        <ZoomButton k={view.k} onReset={() => canvas.zoomBy(1 / view.k)} className="neu" />
        {crumbs}
      </div>
    </>
  );
});
