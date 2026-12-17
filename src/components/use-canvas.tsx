"use client";

// The gestures the canvas and the file window share: wheel and pinch zoom, panning, drawing,
// highlighting, erasing and typing text. The canvas adds picture editing and the lasso through `claim`.
import { useEffect, useRef, useState } from "react";
import { createClientUuid } from "@/lib/client-uuid";
import { erasedBy } from "@/lib/erase";
import type { Mark, Pt, Tool } from "@/lib/marks";
import { penContactAction } from "@/lib/pointer-input";
import { type View, clampK, wheelAction, zoomAt } from "@/lib/view";
import { TextDraft } from "./marks";

// A drag the owner of the canvas has taken over. move gets every point sampled since the last move (in
// world space, newest last). cancel: a second finger arrived and it became a pinch.
export type Claimed = { move: (pts: Pt[], e: React.PointerEvent) => void; up: () => void; cancel?: () => void };
// panning: what the pointer would do if not claimed is pan (Hand, middle button, a finger after a pen).
export type Claim = (e: React.PointerEvent, p: Pt, panning: boolean) => Claimed | "pan" | null;

const avg = (a: number, b: number) => (a + b) / 2;
// Once a pen has touched any surface, a finger pans instead of drawing (palm rejection). It belongs to the
// device, not to one page, so it outlives the canvas being remounted for another page.
const device = { penSeen: false };
// A press on a link that moves less than this many screen pixels is a tap: it follows the link.
const TAP_SLOP = 4;

type Options = {
  tool: Tool;
  marks: Mark[];
  onCommit: (marks: Mark[]) => void;
  claim?: Claim;
  initialView?: View | null;
  onLeave?: (view: View) => void; // called when the surface goes away, with its last view
  // Taps: linkAt names the link under a point (a node), and onTap follows it. Eraser and Lasso never follow.
  linkAt?: (p: Pt, radius: number) => string | null;
  onTap?: (link: string) => void;
};

export function useCanvas({ tool, marks, onCommit, claim, initialView, onLeave, linkAt, onTap }: Options) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [view, setView] = useState<View>(() => initialView ?? { x: 0, y: 0, k: 1 });
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [live, setLive] = useState<{ pts: Pt[]; kind: "ink" | "highlight" } | null>(null);
  // A text box being typed, at a world point. Enter places it; Escape or leaving it empty drops it.
  const [draft, setDraft] = useState<{ at: Pt; s: number } | null>(null);
  // The open box and what's typed in it, so a click elsewhere can place it before anything else happens.
  const draftRef = useRef<{ at: Pt; s: number; text: string } | null>(null);
  const viewRef = useRef(view);
  const marksRef = useRef(marks);
  const leaveRef = useRef(onLeave);
  useEffect(() => {
    viewRef.current = view;
    marksRef.current = marks;
    leaveRef.current = onLeave;
  });
  useEffect(() => () => leaveRef.current?.(viewRef.current), []);
  const g = useRef({
    mode: null as null | "draw" | "erase" | "pan" | "pinch" | "claimed",
    claimed: null as Claimed | null,
    pointers: new Map<number, { x: number; y: number; pointerType: string }>(),
    stroke: [] as Pt[],
    kind: "ink" as "ink" | "highlight",
    erased: null as Mark[] | null,
    pinch: { dist: 0, cx: 0, cy: 0 },
    // A press that began on a link: where it started (screen), and whether it has moved too far to be a tap.
    tap: null as null | { link: string; x: number; y: number; far: boolean },
  });

  // Drop whatever the pointers were doing, without committing it.
  const cancelGesture = () => {
    const s = g.current;
    s.claimed?.cancel?.();
    s.claimed = null;
    s.stroke = [];
    s.tap = null;
    s.mode = null;
    setLive(null);
  };

  const toWorld = (sx: number, sy: number, v = viewRef.current): Pt => {
    const r = svgRef.current!.getBoundingClientRect();
    return { x: (sx - r.left - v.x) / v.k, y: (sy - r.top - v.y) / v.k };
  };

  useEffect(() => {
    const svg = svgRef.current!;
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(svg);
    // Wheel needs a non-passive listener: pinch on a trackpad arrives as ctrl+wheel.
    // A two-finger drag on a trackpad moves the page; a pinch or a mouse wheel zooms around the pointer.
    let lastPan = 0; // when the last trackpad drag event came: the rest of that drag keeps panning
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const action = wheelAction(
        { deltaX: e.deltaX, deltaY: e.deltaY, deltaMode: e.deltaMode, ctrlKey: e.ctrlKey, wheelDeltaY: (e as WheelEvent & { wheelDeltaY?: number }).wheelDeltaY },
        e.timeStamp - lastPan < 200,
      );
      if (action === "pan") {
        lastPan = e.timeStamp;
        setView((v) => ({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY }));
        return;
      }
      const r = svg.getBoundingClientRect();
      // A trackpad pinch arrives as ctrl+wheel with small steps.
      const rate = e.ctrlKey ? 0.01 : 0.0015;
      setView((v) => zoomAt(v, clampK(v.k * Math.exp(-e.deltaY * rate)), e.clientX - r.left, e.clientY - r.top));
    };
    svg.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      ro.disconnect();
      svg.removeEventListener("wheel", onWheel);
    };
  }, []);

  const placeDraft = (text: string) => {
    const d = draftRef.current;
    if (!d) return; // already placed or dropped
    draftRef.current = null;
    setDraft(null);
    if (text.trim()) onCommit([...marksRef.current, { id: createClientUuid(), by: "you", kind: "text", pts: [d.at], text: text.trim(), s: d.s }]);
  };

  const eraseAt = (p: Pt) => {
    const s = g.current;
    const current = s.erased ?? marksRef.current;
    const hit = new Set(erasedBy(current, p, 14 / viewRef.current.k));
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
    // Palm rejection: a hand resting on an iPad is a touch. While the Pencil is down, a touch is ignored;
    // when the Pencil lands on a resting hand, it takes over. Otherwise the two would make a pinch and the
    // stroke would be lost.
    const contact = penContactAction(e.pointerType, s.pointers.values());
    if (contact === "ignore") return;
    if (contact === "take-over") {
      s.pointers.clear();
      cancelGesture();
    }
    svgRef.current!.setPointerCapture(e.pointerId);
    s.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, pointerType: e.pointerType });
    if (s.pointers.size > 2) return; // a third finger doesn't change the pinch
    if (e.pointerType === "pen") device.penSeen = true;
    const p = { ...toWorld(e.clientX, e.clientY), p: e.pointerType === "pen" ? e.pressure : 0.5 };
    const panning = tool === "hand" || e.button === 1 || (e.pointerType === "touch" && device.penSeen);
    const link = s.pointers.size === 1 && e.button === 0 && tool !== "eraser" && tool !== "lasso" ? (linkAt?.(p, 10 / viewRef.current.k) ?? null) : null;
    s.tap = link ? { link, x: e.clientX, y: e.clientY, far: false } : null;
    const claimed = s.pointers.size === 1 ? claim?.(e, p, panning) : null;

    if (s.pointers.size === 2) {
      s.tap = null;
      setLive(null);
      s.claimed?.cancel?.();
      s.claimed = null;
      s.mode = "pinch";
      s.pinch = pinchState();
    } else if (claimed && claimed !== "pan") {
      s.mode = "claimed";
      s.claimed = claimed;
      s.tap = null; // the press took hold of something else (a picture), so it doesn't also open a node
    } else if (claimed === "pan" || panning || tool === "select") {
      s.mode = "pan"; // Select on empty space moves the page
    } else if (tool === "eraser" || e.button === 5) {
      s.mode = "erase";
      s.erased = null;
      eraseAt(p);
    } else if (tool === "text") {
      e.preventDefault(); // keep focus where it is: the open box, or the new one
      s.mode = null;
      if (s.tap) {
        // on a link: a tap follows it, so no new text box; an open one is placed first so nothing typed is lost
        if (draftRef.current) placeDraft(draftRef.current.text);
      } else if (draftRef.current) {
        placeDraft(draftRef.current.text); // clicking away places the open box; the next click opens a new one
      } else {
        const d = { at: p, s: 1 / viewRef.current.k };
        draftRef.current = { ...d, text: "" };
        setDraft(d);
      }
    } else if (tool === "pen" || tool === "highlighter") {
      s.mode = "draw";
      s.stroke = [p];
      s.kind = tool === "highlighter" ? "highlight" : "ink";
      setLive({ pts: s.stroke, kind: s.kind });
    } else {
      s.mode = null; // a tool this surface doesn't offer
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const s = g.current;
    const prev = s.pointers.get(e.pointerId);
    if (!prev) return;
    s.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, pointerType: prev.pointerType });
    if (s.tap && Math.hypot(e.clientX - s.tap.x, e.clientY - s.tap.y) >= TAP_SLOP) s.tap.far = true;

    const sampled = () =>
      (e.nativeEvent.getCoalescedEvents?.().length ? e.nativeEvent.getCoalescedEvents() : [e.nativeEvent]).map((ev) => ({ ...toWorld(ev.clientX, ev.clientY), p: e.pointerType === "pen" ? ev.pressure : 0.5 }));
    if (s.mode === "draw") {
      s.stroke.push(...sampled());
      setLive({ pts: [...s.stroke], kind: s.kind });
    } else if (s.mode === "claimed") {
      s.claimed!.move(sampled(), e);
    } else if (s.mode === "erase") {
      eraseAt(toWorld(e.clientX, e.clientY));
    } else if (s.mode === "pan") {
      setView((v) => ({ ...v, x: v.x + e.clientX - prev.x, y: v.y + e.clientY - prev.y }));
    } else if (s.mode === "pinch" && s.pointers.size === 2) {
      const next = pinchState();
      const last = s.pinch; // read now: React may run the update after later moves have replaced s.pinch
      const r = svgRef.current!.getBoundingClientRect();
      setView((v) => {
        const k = clampK((v.k * next.dist) / last.dist);
        const wx = (last.cx - r.left - v.x) / v.k;
        const wy = (last.cy - r.top - v.y) / v.k;
        return { k, x: next.cx - r.left - wx * k, y: next.cy - r.top - wy * k };
      });
      s.pinch = next;
    }
  };

  const onPointerUp = (e: React.PointerEvent) => {
    const s = g.current;
    if (!s.pointers.delete(e.pointerId)) return; // ignored, or already ended
    if (s.mode === "pinch" && s.pointers.size === 2) s.pinch = pinchState();
    const tap = s.tap && !s.tap.far && e.type === "pointerup" ? s.tap.link : null;
    s.tap = null;
    if (tap && s.mode === "draw") {
      setLive(null); // a tap on a link follows it and leaves no dot
    } else if (s.mode === "draw") {
      // A Pencil tap with the pen is a dot (the dot of an i); a mouse click that doesn't move leaves nothing.
      if (s.stroke.length > 1 || (e.pointerType === "pen" && s.kind === "ink")) onCommit([...marksRef.current, { id: createClientUuid(), by: "you", kind: s.kind, pts: s.stroke, s: 1 / viewRef.current.k }]);
      setLive(null);
    } else if (s.mode === "claimed") {
      s.claimed!.up();
      s.claimed = null;
    }
    if (s.pointers.size === 0) s.mode = null;
    if (tap) onTap?.(tap);
  };

  // The browser took the pointer away (a system gesture, or the capture was lost). Ink already on the page
  // stays, as if the pen had lifted there; anything else is dropped. A pointer that already ended is ignored.
  const onPointerCancel = (e: React.PointerEvent) => {
    const s = g.current;
    if (s.mode === "draw" && s.pointers.size === 1) return onPointerUp(e);
    if (!s.pointers.delete(e.pointerId)) return;
    cancelGesture();
  };

  const liveMark: Mark | null = live && { id: "live", by: "you", kind: live.kind, pts: live.pts, s: 1 / view.k };
  const textDraft = draft && (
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
  );
  const zoomBy = (f: number) => setView((v) => zoomAt(v, clampK(v.k * f), size.w / 2, size.h / 2));

  return {
    svgRef,
    view,
    setView,
    viewRef,
    size,
    toWorld,
    zoomBy,
    liveMark,
    textDraft,
    handlers: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel, onLostPointerCapture: onPointerCancel },
  };
}
