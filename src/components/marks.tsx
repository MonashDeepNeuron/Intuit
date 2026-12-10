"use client";

// Drawing marks as SVG, shared by the canvas and the file window.
import { getStroke } from "perfect-freehand";
import { memo, useRef, useState } from "react";
import { textSize } from "@/lib/erase";
import { hand } from "@/lib/fonts";
import { centre } from "@/lib/geometry";
import { type Mark, bounds } from "@/lib/marks";
import { nodeBox } from "@/lib/nodes";

// How far around a node's writing a tap still opens it, in screen pixels.
export const LINK_PAD = 10;

// Theme colours come from CSS variables. Snapshots carry no stylesheet, so rasterize() copies their
// current values onto the cloned SVG.
export const INK = "var(--color-ink)";
export const TUTOR = "var(--color-tutor)";

const LAYER: Record<Mark["kind"], number> = { image: 0, highlight: 1, ink: 2, text: 2, line: 2, arrow: 2, box: 2, ellipse: 2, path: 2, note: 2 };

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

export const MarkView = memo(function MarkView({ m }: { m: Mark }) {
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

// Pictures at the back, then highlights, then writing, so a highlight never covers the ink. The stroke
// being drawn sits in its own layer too, so a highlight in progress is already under the writing.
export function MarkLayers({ marks, live, show = (m) => m }: { marks: Mark[]; live: Mark | null; show?: (m: Mark) => Mark }) {
  return [0, 1, 2].map((layer) => (
    <g key={layer}>
      {marks.filter((m) => LAYER[m.kind] === layer).map((m) => <MarkView key={m.id} m={show(m)} />)}
      {live && LAYER[live.kind] === layer && <MarkView m={live} />}
    </g>
  ));
}

// One line of typing on the page. Enter or clicking away places it; Escape drops it.
export function TextDraft({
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
        if (e.key === "Escape") {
          e.stopPropagation(); // Escape drops the text, not the file window around it
          finish("");
        }
      }}
      onBlur={() => finish(text)}
      aria-label="Type on the page. Enter to place it, Escape to cancel"
      placeholder="Type"
      className="absolute z-10 min-w-24 rounded-md bg-transparent font-hand text-graphite outline-2 outline-dashed outline-primary/60 placeholder:text-graphite-soft/60"
      style={{ left, top, fontSize, lineHeight: 1, width: `${Math.max(4, text.length + 1)}ch` }}
    />
  );
}

// Each node's handwriting, underlined like a link. The underline is part of the page the tutor sees; the
// hover shade (data-ui) is not. linkable: the current tool follows links (not Eraser or Lasso).
export function NodeLinks({ marks, k, linkable }: { marks: Mark[]; k: number; linkable: boolean }) {
  const groups = new Map<string, Mark[]>();
  for (const m of marks) if (m.kind === "ink" && m.node) groups.set(m.node, [...(groups.get(m.node) ?? []), m]);
  return [...groups].map(([id, strokes]) => {
    const b = nodeBox(strokes, LINK_PAD / k); // the same box a tap opens
    const y = b.y1 - 4 / k; // the underline, just under the writing
    return (
      <g key={id}>
        <g data-ui>
          <rect
            x={b.x0}
            y={b.y0}
            width={b.x1 - b.x0}
            height={b.y1 - b.y0}
            rx={6 / k}
            fill="transparent"
            className={`node-link ${linkable ? "cursor-pointer" : ""}`}
          />
        </g>
        <path d={`M${b.x0 + LINK_PAD / k},${y} H${b.x1 - LINK_PAD / k}`} style={{ stroke: "var(--color-primary)" }} strokeWidth={2 / k} strokeLinecap="round" fill="none" />
      </g>
    );
  });
}

// A node's handwriting drawn small, for the breadcrumb.
export function NodeGlyph({ strokes, height = 28, maxWidth = 120 }: { strokes: Mark[]; height?: number; maxWidth?: number }) {
  if (!strokes.length) return null;
  const b = bounds(strokes.flatMap((m) => m.pts));
  const pad = 4 * strokes[0].s;
  const w = b.x1 - b.x0 + 2 * pad;
  const h = b.y1 - b.y0 + 2 * pad;
  const scale = Math.min(height / h, maxWidth / w);
  return (
    <svg viewBox={`${b.x0 - pad} ${b.y0 - pad} ${w} ${h}`} width={w * scale} height={h * scale} aria-hidden className="shrink-0">
      {strokes.map((m) => (
        <MarkView key={m.id} m={m} />
      ))}
    </svg>
  );
}
