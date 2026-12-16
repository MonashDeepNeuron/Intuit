"use client";

import { ChevronRight } from "lucide-react";
import { nodeStrokes } from "@/lib/nodes";
import type { Page } from "@/lib/pages";
import { NodeGlyph } from "./marks";

// Where you are in the tree: Main, then each node's handwriting. Tapping a crumb goes back to it.
// Hidden on the main page.
export function Breadcrumb({ pages, trail, onGo }: { pages: Record<string, Page>; trail: string[]; onGo: (id: string) => void }) {
  if (trail.length < 2) return null;
  return (
    <nav aria-label="Pages" className="neu flex max-w-[calc(100vw-12rem)] items-center overflow-x-auto rounded-full px-1 text-graphite">
      <ol className="flex items-center">
        {trail.map((id, i) => {
          const page = pages[id];
          const last = i === trail.length - 1;
          const parent = page.parent ? pages[page.parent] : null;
          const name = page.parent ? (page.notes?.title ?? "Untitled node") : "Main";
          return (
            <li key={id} className="flex items-center">
              {i > 0 && <ChevronRight aria-hidden className="size-4 shrink-0 text-graphite-soft" />}
              <button
                type="button"
                onClick={() => onGo(id)}
                disabled={last}
                aria-current={last ? "page" : undefined}
                aria-label={name}
                title={name}
                className={`flex h-11 min-w-11 cursor-pointer items-center justify-center rounded-full px-3 text-sm font-bold transition-colors duration-150 disabled:cursor-default ${
                  last ? "text-graphite" : "text-graphite-soft hover:bg-graphite/5 hover:text-primary"
                }`}
              >
                {parent ? <NodeGlyph strokes={nodeStrokes(parent.marks, id)} /> : "Main"}
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
