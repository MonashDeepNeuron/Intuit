"use client";

import { getStroke } from "perfect-freehand";
import { RotateCw, Trash2, X } from "lucide-react";
import { forwardRef, memo, useEffect, useImperativeHandle, useRef, useState } from "react";
import { erasedBy, textSize } from "@/lib/erase";
import { hand } from "@/lib/fonts";
import { type Box, angleTo, centre, corners, hitImage, resizeFromCorner, turn90 } from "@/lib/geometry";

export type Pt = { x: number; y: number; p?: number };
// "note" is the tutor's spoken reply, pinned at pts[0] to the writing it is about.
export type TutorKind = "text" | "line" | "arrow" | "box" | "ellipse" | "path" | "note";
// s = world units per screen pixel when the mark was made, so marks keep their on-screen size at any zoom.
export type Mark =
  | { id: string; by: "you"; kind: "ink"; pts: Pt[]; s: number }
  | { id: string; by: "you"; kind: "highlight"; pts: Pt[]; s: number }
  // Typed text; pts[0] is its top-left.
  | { id: string; by: "you"; kind: "text"; pts: Pt[]; text: string; s: number }
  // An imported picture or PDF page; pts are its top-left and bottom-right corners.
  // rot: degrees clockwise about its centre.
  | { id: string; by: "you"; kind: "image"; pts: Pt[]; href: string; s: number; rot?: number }
  | { id: string; by: "tutor"; kind: TutorKind; pts: Pt[]; text: string; delay: number; s: number };
type ImageMark = Extract<Mark, { kind: "image" }>;
const boxOf = (m: ImageMark): Box => bounds(m.pts);
const withBox = (m: ImageMark, b: Box, rot: number): ImageMark => ({ ...m, pts: [{ x: b.x0, y: b.y0 }, { x: b.x1, y: b.y1 }], rot });
export type Tool = "select" | "pen" | "highlighter" | "text" | "eraser" | "lasso" | "hand";
// view: image pixels = world * k + (x, y).
export type Snapshot = {
  image: string;
  focus?: string;
  width: number;
  height: number;
  unit: number;
  toWorld: (p: Pt) => Pt;
  view: { k: number; x: number; y: number };
};
export type BoardHandle = {
  snapshot: (focus?: Pt[] | null) => Promise<Snapshot>;
  visible: () => { x0: number; y0: number; x1: number; y1: number }; // the world area on screen
};

// Theme colours come from CSS variables. Snapshots carry no stylesheet, so rasterize() copies their
// current values onto the cloned SVG.
const INK = "var(--color-ink)";
const TUTOR = "var(--color-tutor)";
const THEME_VARS = ["--color-ink", "--color-tutor"];
const LASSO = "#d97a1e";
const SNAPSHOT_MAX = 1024;
// Lucide's "pencil" icon (ISC licence), filled white so it shows over ink. The hotspot (2, 22) is its tip.
const PENCIL_CURSOR = `url("data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="white" stroke="#111113" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/><path d="m15 5 4 4"/></svg>`,
)}") 2 22, crosshair`;
const CROP_MAX = 640;
const LAYER: Record<Mark["kind"], number> = { image: 0, highlight: 1, ink: 2, text: 2, line: 2, arrow: 2, box: 2, ellipse: 2, path: 2, note: 2 };
const CURSOR: Record<Tool, string> = {
  select: "default",
  pen: PENCIL_CURSOR,
  highlighter: "crosshair",
  text: "text",
  eraser: "cell",
  lasso: "crosshair",
  hand: "grab",
};

const avg = (a: number, b: number) => (a + b) / 2;
function outlinePath(points: number[][]) {
  if (points.length < 4) return "";
  let [a, b] = points;
  const c = points[2];
  let d = `M${a[0]},${a[1]} Q${b[0]},${b[1]} ${avg(b[0], c[0])},${avg(b[1], c[1])} T`;
  for (let i = 2; i < points.length - 1; i++) {
    a = points[i];
    b = points[i + 1];
    d += `${avg(a[0], b[0])},${avg(a[1], b[1])} `;
  }
  return d + "Z";
}
const loopPath = (pts: Pt[]) => `M${pts.map((p) => `${p.x},${p.y}`).join(" L")} Z`;
const bounds = (pts: Pt[]) => {
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
};

async function rasterize(clone: SVGSVGElement, viewBox: string, w: number, h: number) {
  clone.querySelector("[data-grid]")?.remove();
  clone.querySelector("[data-ui]")?.remove(); // selection handles are not part of the page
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

const MarkView = memo(function MarkView({ m }: { m: Mark }) {
  if (m.kind === "image") {
    const b = bounds(m.pts);
    const c = centre(b);
    return (
      <image
        href={m.href}
        x={b.x0}
        y={b.y0}
        width={b.x1 - b.x0}
        height={b.y1 - b.y0}
        preserveAspectRatio="none"
        transform={m.rot ? `rotate(${m.rot} ${c.x} ${c.y})` : undefined}
      />
    );
  }
  if (m.kind === "highlight") {
    // A literal colour and opacity, so it looks the same in snapshots and in both themes.
    return (
      <polyline
        points={m.pts.map((p) => `${p.x},${p.y}`).join(" ")}
        fill="none"
        stroke="#facc15"
        strokeOpacity={0.45}
        strokeWidth={18 * m.s}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    );
  }
  if (m.by === "you" && m.kind === "text") {
    return (
      <text x={m.pts[0].x} y={m.pts[0].y} dominantBaseline="hanging" fontSize={textSize(m)} style={{ fill: INK }} fontFamily={`${hand.style.fontFamily}, cursive`}>
        {m.text}
      </text>
    );
  }
  if (m.by === "you") {
    const pressure = m.pts.some((p) => p.p !== undefined && p.p !== 0.5);
    // perfect-freehand has fixed internal distances, so build the outline in screen pixels and scale it back.
    const outline = getStroke(
      m.pts.map((p) => [p.x / m.s, p.y / m.s, p.p ?? 0.5]),
      { size: 3.4, thinning: 0.55, smoothing: 0.5, streamline: 0.45, simulatePressure: !pressure },
    );
    return <path d={outlinePath(outline.map(([x, y]) => [x * m.s, y * m.s]))} style={{ fill: INK }} />;
  }
  const [p0, p1 = p0] = m.pts;
  if (!p0) return null;
  const ink = { strokeWidth: 2.6 * m.s, fill: "none", strokeLinecap: "round", strokeLinejoin: "round" } as const;
  const anim = { className: "ink-in", pathLength: 1, style: { stroke: TUTOR, animationDelay: `${m.delay}ms` } };
  switch (m.kind) {
    case "text":
      return (
        <text
          x={p0.x}
          y={p0.y}
          dominantBaseline="hanging"
          fontSize={textSize(m)}
          style={{ fill: TUTOR, animationDelay: `${m.delay}ms` }}
          fontFamily={`${hand.style.fontFamily}, cursive`}
          className="word-in"
        >
          {m.text}
        </text>
      );
    case "line":
    case "arrow":
      return (
        <path
          d={`M${p0.x},${p0.y} L${p1.x},${p1.y}`}
          markerEnd={m.kind === "arrow" ? "url(#arrowhead)" : undefined}
          {...ink}
          {...anim}
        />
      );
    case "box":
      return (
        <rect
          x={Math.min(p0.x, p1.x)}
          y={Math.min(p0.y, p1.y)}
          width={Math.abs(p1.x - p0.x)}
          height={Math.abs(p1.y - p0.y)}
          rx={8 * m.s}
          {...ink}
          {...anim}
        />
      );
    case "ellipse":
      return (
        <ellipse
          cx={avg(p0.x, p1.x)}
          cy={avg(p0.y, p1.y)}
          rx={Math.abs(p1.x - p0.x) / 2}
          ry={Math.abs(p1.y - p0.y) / 2}
          {...ink}
          {...anim}
        />
      );
    case "path":
      return <polyline points={m.pts.map((p) => `${p.x},${p.y}`).join(" ")} {...ink} {...anim} />;
    case "note":
      return null; // drawn as HTML over the page, so it stays readable at any zoom and is left out of snapshots
  }
});

type View = { x: number; y: number; k: number };
// Zoom to k while the screen point (sx, sy) stays put.
const zoomAt = (v: View, k: number, sx: number, sy: number): View => ({
  k,
  x: sx - ((sx - v.x) * k) / v.k,
  y: sy - ((sy - v.y) * k) / v.k,
});
// A million-fold range. Past this, browser SVG precision (float32) starts to wobble.
const clampK = (k: number) => Math.min(1e3, Math.max(1e-3, k));
const zoomLabel = (k: number) => (k >= 0.1 ? `${Math.round(k * 100).toLocaleString()}%` : `${(k * 100).toPrecision(2)}%`);

type Props = {
  marks: Mark[];
  tool: Tool;
  onCommit: (marks: Mark[]) => void;
  lasso: Pt[] | null;
  onLasso: (pts: Pt[] | null) => void;
  popover?: React.ReactNode;
};

export const Board = forwardRef<BoardHandle, Props>(function Board({ marks, tool, onCommit, lasso, onLasso, popover }, ref) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [view, setView] = useState<View>({ x: 0, y: 0, k: 1 });
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [live, setLive] = useState<Pt[] | null>(null);
  const [liveKind, setLiveKind] = useState<"ink" | "highlight">("ink");
  // A text box being typed, at a world point. Enter places it; Escape or leaving it empty drops it.
  const [draft, setDraft] = useState<{ at: Pt; s: number } | null>(null);
  // The open box and what's typed in it, so a click elsewhere can place it before anything else happens.
  const draftRef = useRef<{ at: Pt; s: number; text: string } | null>(null);
  const placeDraft = (text: string) => {
    const d = draftRef.current;
    if (!d) return; // already placed or dropped
    draftRef.current = null;
    setDraft(null);
    if (text.trim()) onCommit([...marksRef.current, { id: crypto.randomUUID(), by: "you", kind: "text", pts: [d.at], text: text.trim(), s: d.s }]);
  };
  // The picture selected with Select, and its box and rotation while a drag is changing them.
  const [selectedId, setSelected] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ box: Box; rot: number } | null>(null);
  const selected = tool === "select" ? marks.find((m): m is ImageMark => m.id === selectedId && m.kind === "image") : undefined;
  const [liveLasso, setLiveLasso] = useState<Pt[] | null>(null);
  const g = useRef({
    mode: null as null | "draw" | "erase" | "lasso" | "pan" | "pinch" | "move" | "resize" | "rotate",
    // A picture being edited with Select: where the drag started and the picture as it was.
    edit: { id: "", start: { x: 0, y: 0 } as Pt, box: { x0: 0, y0: 0, x1: 0, y1: 0 } as Box, rot: 0, corner: 0 as 0 | 1 | 2 | 3 },
    pointers: new Map<number, { x: number; y: number }>(),
    penSeen: false,
    stroke: [] as Pt[],
    erased: null as Mark[] | null,
    pinch: { dist: 0, cx: 0, cy: 0 },
  });
  const viewRef = useRef(view);
  const marksRef = useRef(marks);
  useEffect(() => {
    viewRef.current = view;
    marksRef.current = marks;
  });

  const toWorld = (sx: number, sy: number, v = viewRef.current): Pt => {
    const r = svgRef.current!.getBoundingClientRect();
    return { x: (sx - r.left - v.x) / v.k, y: (sy - r.top - v.y) / v.k };
  };

  useImperativeHandle(ref, () => ({
    async snapshot(focus) {
      const svg = svgRef.current!;
      const { width: w, height: h } = svg.getBoundingClientRect();
      const scale = Math.min(1, SNAPSHOT_MAX / Math.max(w, h));
      const v = { ...viewRef.current };
      const image = await rasterize(svg.cloneNode(true) as SVGSVGElement, `0 0 ${w} ${h}`, Math.round(w * scale), Math.round(h * scale));

      // Close-up of the lassoed area, rendered straight from world space so it's sharp at any zoom.
      let crop: string | undefined;
      if (focus?.length) {
        const b = bounds(focus);
        const pad = 0.12 * Math.max(b.x1 - b.x0, b.y1 - b.y0);
        const bw = b.x1 - b.x0 + 2 * pad;
        const bh = b.y1 - b.y0 + 2 * pad;
        const s = CROP_MAX / Math.max(bw, bh);
        const clone = svg.cloneNode(true) as SVGSVGElement;
        clone.querySelector("[data-world]")!.removeAttribute("transform");
        crop = await rasterize(clone, `${b.x0 - pad} ${b.y0 - pad} ${bw} ${bh}`, Math.round(bw * s), Math.round(bh * s));
      }
      return {
        image,
        focus: crop,
        width: Math.round(w * scale),
        height: Math.round(h * scale),
        unit: 1 / v.k,
        toWorld: (p) => ({ x: (p.x / scale - v.x) / v.k, y: (p.y / scale - v.y) / v.k }),
        view: { k: v.k * scale, x: v.x * scale, y: v.y * scale },
      };
    },
    visible() {
      const { width: w, height: h } = svgRef.current!.getBoundingClientRect();
      const v = viewRef.current;
      return { x0: -v.x / v.k, y0: -v.y / v.k, x1: (w - v.x) / v.k, y1: (h - v.y) / v.k };
    },
  }));

  useEffect(() => {
    const svg = svgRef.current!;
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(svg);
    // Wheel needs a non-passive listener: pinch on a trackpad arrives as ctrl+wheel.
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = svg.getBoundingClientRect();
      // The wheel zooms around the pointer. A trackpad pinch arrives as ctrl+wheel with small steps.
      const rate = e.ctrlKey ? 0.01 : 0.0015;
      setView((v) => zoomAt(v, clampK(v.k * Math.exp(-e.deltaY * rate)), e.clientX - r.left, e.clientY - r.top));
    };
    svg.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      ro.disconnect();
      svg.removeEventListener("wheel", onWheel);
    };
  }, []);

  const eraseAt = (p: Pt) => {
    const s = g.current;
    const radius = 14 / viewRef.current.k;
    const current = s.erased ?? marksRef.current;
    const hit = new Set(erasedBy(current, p, radius));
    const kept = current.filter((m) => !hit.has(m.id));
    if (kept.length !== current.length) {
      s.erased = kept;
      onCommit(kept);
    }
  };

  const pinchState = () => {
    const [a, b] = [...g.current.pointers.values()];
    return { dist: Math.hypot(a.x - b.x, a.y - b.y), cx: avg(a.x, b.x), cy: avg(a.y, b.y) };
  };

  const onPointerDown = (e: React.PointerEvent) => {
    const s = g.current;
    svgRef.current!.setPointerCapture(e.pointerId);
    s.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (e.pointerType === "pen") s.penSeen = true;
    const p = { ...toWorld(e.clientX, e.clientY), p: e.pointerType === "pen" ? e.pressure : 0.5 };

    if (s.pointers.size === 2) {
      setLive(null);
      setLiveLasso(null);
      s.mode = "pinch";
      s.pinch = pinchState();
    } else if (tool === "select" && e.button === 0) {
      const handle = (e.target as Element).closest("[data-handle]")?.getAttribute("data-handle");
      const hit = handle && selected ? selected : [...marksRef.current].reverse().find((m): m is ImageMark => m.kind === "image" && hitImage(boxOf(m), m.rot ?? 0, p));
      if (!hit) {
        setSelected(null);
        s.mode = "pan"; // dragging empty space moves the page
      } else {
        setSelected(hit.id);
        s.edit = { id: hit.id, start: p, box: boxOf(hit), rot: hit.rot ?? 0, corner: 0 };
        if (handle === "rotate") s.mode = "rotate";
        else if (handle) {
          s.mode = "resize";
          s.edit.corner = Number(handle) as 0 | 1 | 2 | 3;
        } else s.mode = "move";
      }
    } else if (tool === "hand" || tool === "select" || e.button === 1 || (e.pointerType === "touch" && s.penSeen)) {
      s.mode = "pan";
    } else if (tool === "eraser" || e.button === 5) {
      s.mode = "erase";
      s.erased = null;
      eraseAt(p);
    } else if (tool === "lasso") {
      s.mode = "lasso";
      s.stroke = [p];
      setLiveLasso(s.stroke);
    } else if (tool === "text") {
      e.preventDefault(); // keep focus where it is: the open box, or the new one
      s.mode = null;
      if (draftRef.current) {
        placeDraft(draftRef.current.text); // clicking away places the open box; the next click opens a new one
      } else {
        const d = { at: p, s: 1 / viewRef.current.k };
        draftRef.current = { ...d, text: "" };
        setDraft(d);
      }
    } else {
      s.mode = "draw";
      s.stroke = [p];
      setLiveKind(tool === "highlighter" ? "highlight" : "ink");
      setLive(s.stroke);
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const s = g.current;
    const prev = s.pointers.get(e.pointerId);
    if (!prev) return;
    s.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (s.mode === "draw" || s.mode === "lasso") {
      const events = e.nativeEvent.getCoalescedEvents?.() ?? [e.nativeEvent];
      for (const ev of events) {
        s.stroke.push({ ...toWorld(ev.clientX, ev.clientY), p: e.pointerType === "pen" ? ev.pressure : 0.5 });
      }
      (s.mode === "draw" ? setLive : setLiveLasso)([...s.stroke]);
    } else if (s.mode === "erase") {
      eraseAt(toWorld(e.clientX, e.clientY));
    } else if (s.mode === "move" || s.mode === "resize" || s.mode === "rotate") {
      const p = toWorld(e.clientX, e.clientY);
      const { box, rot, start, corner } = s.edit;
      if (s.mode === "move") {
        const dx = p.x - start.x;
        const dy = p.y - start.y;
        setEditing({ box: { x0: box.x0 + dx, y0: box.y0 + dy, x1: box.x1 + dx, y1: box.y1 + dy }, rot });
      } else if (s.mode === "resize") setEditing({ box: resizeFromCorner(box, rot, corner, p), rot });
      else setEditing({ box, rot: Math.round(angleTo(centre(box), p)) });
    } else if (s.mode === "pan") {
      setView((v) => ({ ...v, x: v.x + e.clientX - prev.x, y: v.y + e.clientY - prev.y }));
    } else if (s.mode === "pinch" && s.pointers.size === 2) {
      const next = pinchState();
      const r = svgRef.current!.getBoundingClientRect();
      setView((v) => {
        const k = clampK((v.k * next.dist) / s.pinch.dist);
        const wx = (s.pinch.cx - r.left - v.x) / v.k;
        const wy = (s.pinch.cy - r.top - v.y) / v.k;
        return { k, x: next.cx - r.left - wx * k, y: next.cy - r.top - wy * k };
      });
      s.pinch = next;
    }
  };

  const onPointerUp = (e: React.PointerEvent) => {
    const s = g.current;
    s.pointers.delete(e.pointerId);
    if (s.mode === "draw") {
      if (s.stroke.length > 1) {
        const kind = tool === "highlighter" ? "highlight" : "ink";
        onCommit([...marksRef.current, { id: crypto.randomUUID(), by: "you", kind, pts: s.stroke, s: 1 / viewRef.current.k }]);
      }
      setLive(null);
    } else if (s.mode === "lasso") {
      const b = bounds(s.stroke);
      const big = Math.max(b.x1 - b.x0, b.y1 - b.y0) * viewRef.current.k > 24;
      onLasso(big ? s.stroke : null);
      setLiveLasso(null);
    } else if (s.mode === "move" || s.mode === "resize" || s.mode === "rotate") {
      if (editing) editPicture(s.edit.id, editing.box, editing.rot); // one undo step per drag
      setEditing(null);
    }
    if (s.pointers.size === 0) s.mode = null;
  };

  const editPicture = (id: string, box: Box, rot: number) =>
    onCommit(marksRef.current.map((m) => (m.id === id && m.kind === "image" ? withBox(m, box, rot) : m)));
  const deletePicture = (id: string) => {
    onCommit(marksRef.current.filter((m) => m.id !== id));
    setSelected(null);
  };

  // Delete or Backspace removes the selected picture; Escape lets go of it.
  useEffect(() => {
    if (!selected) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("input, textarea")) return;
      if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        deletePicture(selected.id);
      } else if (e.key === "Escape") setSelected(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }); // re-subscribes each render, so it always sees the current selection

  const zoomBy = (f: number) => setView((v) => zoomAt(v, clampK(v.k * f), size.w / 2, size.h / 2));

  // Grid re-scales by fives like graph paper: minor lines stay 20-100px apart on screen.
  const level = 5 ** Math.floor(Math.log(view.k) / Math.log(5));
  const minor = 20 / level;
  const gridTransform = `translate(${view.x} ${view.y}) scale(${view.k})`;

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
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        role="img"
        aria-label="Shared page. Draw with a pen, mouse or finger; drag with two fingers to move around."
      >
        <defs>
          <pattern id="grid-minor" width={minor} height={minor} patternUnits="userSpaceOnUse" patternTransform={gridTransform}>
            <path d={`M${minor} 0H0V${minor}`} fill="none" style={{ stroke: "var(--color-grid)" }} strokeWidth={1 / view.k} />
          </pattern>
          <pattern id="grid-major" width={minor * 5} height={minor * 5} patternUnits="userSpaceOnUse" patternTransform={gridTransform}>
            <path d={`M${minor * 5} 0H0V${minor * 5}`} fill="none" style={{ stroke: "var(--color-grid-major)" }} strokeWidth={1.2 / view.k} />
          </pattern>
          <marker id="arrowhead" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M1 1L9 5L1 9" fill="none" style={{ stroke: TUTOR }} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
          </marker>
        </defs>
        <g data-grid>
          <rect width="100%" height="100%" fill="url(#grid-minor)" />
          <rect width="100%" height="100%" fill="url(#grid-major)" />
        </g>
        <g data-world transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
          {/* Pictures at the back, then highlights, then writing, so a highlight never covers the ink. */}
          {[0, 1, 2].map((layer) =>
            marks
              .filter((m) => LAYER[m.kind] === layer)
              .map((m) => <MarkView key={m.id} m={editing && m.id === selectedId && m.kind === "image" ? withBox(m, editing.box, editing.rot) : m} />),
          )}
          {live && <MarkView m={{ id: "live", by: "you", kind: liveKind, pts: live, s: 1 / view.k }} />}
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
              <p className="py-1">{m.text}</p>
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

      {draft && (
        <TextDraft
          key={`${draft.at.x},${draft.at.y}`}
          left={draft.at.x * view.k + view.x}
          top={draft.at.y * view.k + view.y}
          fontSize={22 * draft.s * view.k}
          onType={(text) => {
            if (draftRef.current) draftRef.current.text = text;
          }}
          onDone={placeDraft}
        />
      )}

      <button
        type="button"
        onClick={() => zoomBy(1 / view.k)}
        aria-label={`Zoom ${zoomLabel(view.k)}. Reset to 100%`}
        title="Reset zoom to 100%"
        className="neu absolute left-4 top-[max(1rem,env(safe-area-inset-top))] h-11 min-w-16 cursor-pointer rounded-full px-4 text-sm font-bold text-graphite-soft tabular-nums transition-colors duration-150 hover:text-primary"
      >
        {zoomLabel(view.k)}
      </button>
    </>
  );
});

// One line of typing on the page. Enter or clicking away places it; Escape drops it.
function TextDraft({
  left,
  top,
  fontSize,
  onType,
  onDone,
}: {
  left: number;
  top: number;
  fontSize: number;
  onType: (text: string) => void;
  onDone: (text: string) => void;
}) {
  const [text, setText] = useState("");
  const done = useRef(false);
  const finish = (t: string) => {
    if (done.current) return;
    done.current = true;
    onDone(t);
  };
  return (
    <input
      autoFocus
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        onType(e.target.value);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") finish(text);
        if (e.key === "Escape") finish("");
      }}
      onBlur={() => finish(text)}
      aria-label="Type on the page. Enter to place it, Escape to cancel"
      placeholder="Type"
      className="absolute z-10 min-w-24 rounded-md bg-transparent font-hand text-graphite outline-2 outline-dashed outline-primary/60 placeholder:text-graphite-soft/60"
      style={{ left, top, fontSize, lineHeight: 1, width: `${Math.max(4, text.length + 1)}ch` }}
    />
  );
}
