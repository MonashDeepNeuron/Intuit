// Pictures of whole pages, for the tutor to look at other pages of the tree (the view_page tool).
// The browser sends a page's picture whenever its notes are written; the server keeps the latest per page,
// per session (see session.ts), bounded by bytes. globalThis, because Next can load each route in its own bundle.
import { textSize } from "./erase.ts";
import { corners } from "./geometry.ts";
import { type Mark, bounds } from "./marks.ts";
import { BoundedStore } from "./bounded-store.ts";
import type { TreeNode } from "./tree-context.ts";

export type Picture = { image: string; width: number; height: number }; // base64 JPEG
export const PICTURE_LIMITS = {
  maxEntryBytes: 2_600_000, // a little over the largest picture /api/pictures accepts
  maxSessionBytes: 32_000_000,
  maxBytes: 128_000_000,
  maxEntries: 5_000,
};

// The world area everything on a page covers (tutor notes are HTML, not part of the page picture). Null when empty.
export function pageArea(marks: Mark[]) {
  const pts = marks.flatMap((m) => {
    if (m.kind === "note") return [];
    if (m.kind === "text") {
      const size = textSize(m);
      return [m.pts[0], { x: m.pts[0].x + 0.6 * size * m.text.length, y: m.pts[0].y + size }];
    }
    if (m.kind === "image") return corners(bounds(m.pts), m.rot ?? 0);
    return m.pts;
  });
  return pts.length ? bounds(pts) : null;
}

const store = globalThis as { pictureStore?: BoundedStore<Picture> };
const pictures = () => (store.pictureStore ??= new BoundedStore<Picture>(PICTURE_LIMITS, (p) => p.image.length + 64));
export const getPicture = (session: string, pageId: string) => pictures().get(session, pageId);
export const setPicture = (session: string, pageId: string, p: Picture | null) => pictures().set(session, pageId, p);
export const pictureStats = () => pictures().stats();

type Block = { type: "text"; text: string } | { type: "image"; source: { type: "base64"; media_type: "image/jpeg"; data: string } };

// The view_page tool's answer: a living page's picture, or plain words saying why not.
export function viewPage(session: string, tree: TreeNode[], id: string): string | Block[] {
  const n = tree.find((t) => t.id === id);
  if (!n) return `No page with id "${id}".`;
  const p = getPicture(session, id);
  if (!p) return "No picture of that page yet. Use read_notes instead.";
  return [
    { type: "text", text: `The whole of the page "${n.title}" (${p.width}×${p.height}px). The student's ink is grey, yours is coral red.` },
    { type: "image", source: { type: "base64", media_type: "image/jpeg", data: p.image } },
  ];
}
