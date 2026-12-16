"use client";

import { useEffect, useRef, useState } from "react";
import type { Change } from "@/lib/changes";

export type ContextCount = {
  total: number;
  limit: number;
  parts: { instructions: number; conversation: number; tree: number; page: number; closeup: number; changes: number };
  pending: Change | null;
};
// looked: what the last answer read from the tree and searched on the web (each search $0.01).
export type Spend = { turnUsd: number; spentUsd: number; capUsd: number; model: string; looked?: { pages: string[]; viewed?: string[]; searches: number } };

const PARTS: [keyof ContextCount["parts"], string][] = [
  ["instructions", "Teaching instructions"],
  ["conversation", "Conversation so far"],
  ["tree", "Connected pages"],
  ["page", "Picture of the page"],
  ["closeup", "Close-up of the circled part"],
  ["changes", "Changes since the tutor last looked"],
];
const R = 16;
const CIRC = 2 * Math.PI * R;

// How full the tutor's context is for the next question. Tap for what it's made of and what it cost.
// count: null while the first count runs; "error" when counting is unavailable.
export function ContextRing({ count, spend }: { count: ContextCount | null | "error"; spend: Spend | null }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !box.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("pointerdown", close);
    window.addEventListener("keydown", close);
    return () => {
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("keydown", close);
    };
  }, [open]);

  const ok = count && count !== "error" ? count : null;
  const share = ok ? Math.min(1, ok.total / ok.limit) : 0;
  const pct = Math.round(share * 100);
  const high = share > 0.8;
  const label = ok ? `${pct}%` : count === "error" ? "–" : "";

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label={ok ? `Tutor context ${pct}% full. Show details` : "Tutor context. Show details"}
        title="How much the tutor is reading"
        className="neu grid size-14 cursor-pointer place-items-center rounded-full text-graphite"
      >
        {/* The ring and the label share one grid cell, centred, with fixed sizes: an absolutely placed svg
            without a width is sized differently from browser to browser. The ring starts at 12 o'clock and
            fills clockwise. */}
        <svg viewBox="0 0 40 40" width={44} height={44} className="col-start-1 row-start-1 size-11 -rotate-90" aria-hidden>
          <circle cx={20} cy={20} r={R} fill="none" strokeWidth={4} className="stroke-graphite/10" />
          <circle
            cx={20}
            cy={20}
            r={R}
            fill="none"
            strokeWidth={4}
            strokeLinecap="round"
            strokeDasharray={CIRC}
            strokeDashoffset={CIRC * (1 - share)}
            className={`transition-[stroke-dashoffset] duration-300 ease-out ${high ? "stroke-primary" : "stroke-graphite-soft"}`}
          />
        </svg>
        <span className={`col-start-1 row-start-1 text-xs font-bold leading-none tabular-nums ${high ? "text-primary" : ""}`}>{label}</span>
      </button>

      {open && (
        <div role="dialog" aria-label="Tutor context" className="neu absolute right-0 top-16 z-20 w-72 rounded-3xl p-4 text-sm text-graphite">
          {ok ? (
            <>
              <p className="mb-3 font-bold">
                <span className="tabular-nums">{ok.total.toLocaleString()}</span> of{" "}
                <span className="tabular-nums">{ok.limit.toLocaleString()}</span> tokens
              </p>
              <dl className="flex flex-col gap-1.5">
                {PARTS.map(([key, name]) => (
                  <div key={key} className="flex justify-between gap-3">
                    <dt className="text-graphite-soft">{name}</dt>
                    <dd className="tabular-nums">{ok.parts[key].toLocaleString()}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-3 text-graphite-soft">{pendingLabel(ok.pending)}</p>
              {high && <p className="mt-2 text-primary">Near the limit: the oldest parts of the conversation will be left out.</p>}
            </>
          ) : (
            <p className="text-graphite-soft">{count === "error" ? "Counting is unavailable right now. Asking still works." : "Counting…"}</p>
          )}
          <p className="mt-3 border-t border-graphite/10 pt-3 text-graphite-soft tabular-nums" title={spend ? `Model: ${spend.model}. Resets when the server restarts.` : undefined}>
            {spend
              ? `Last reply $${spend.turnUsd.toFixed(3)} · $${spend.spentUsd.toFixed(2)} of $${spend.capUsd.toFixed(2)}`
              : "No replies yet"}
          </p>
          {spend?.looked && (spend.looked.pages.length > 0 || !!spend.looked.viewed?.length || spend.looked.searches > 0) && (
            <p className="mt-1 text-graphite-soft">{lookedLabel(spend.looked)}</p>
          )}
        </div>
      )}
    </div>
  );
}

// "The last answer read Pythagoras, looked at Angles and searched the web once ($0.01)."
function lookedLabel({ pages, viewed = [], searches }: { pages: string[]; viewed?: string[]; searches: number }) {
  const read = pages.length ? `read ${[...new Set(pages)].join(", ")}` : "";
  const saw = viewed.length ? `looked at ${[...new Set(viewed)].join(", ")}` : "";
  const searched = searches ? `searched the web ${searches === 1 ? "once" : `${searches} times`} ($${(searches * 0.01).toFixed(2)})` : "";
  const parts = [read, saw, searched].filter(Boolean);
  return `The last answer ${parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : parts[0]}.`;
}

// "2 new strokes, 1 erased since the tutor last looked", leaving out whichever count is zero.
function pendingLabel(change: Change | null) {
  if (!change) return "Nothing new since the tutor last looked.";
  const { added, erased } = change;
  const noun = (n: number) => (n === 1 ? "stroke" : "strokes");
  const parts = [];
  if (added.length) parts.push(`${added.length} new ${noun(added.length)}`);
  if (erased.length) parts.push(`${erased.length} ${added.length ? "" : `${noun(erased.length)} `}erased`);
  return `${parts.join(", ")} since the tutor last looked.`;
}
