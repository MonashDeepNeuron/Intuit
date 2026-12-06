// What can be on a page or in a file window, in world units.
export type Pt = { x: number; y: number; p?: number };
// "note" is the tutor's spoken reply, pinned at pts[0] to the writing it is about.
export type TutorKind = "text" | "line" | "arrow" | "box" | "ellipse" | "path" | "note";
// s = world units per screen pixel when the mark was made, so marks keep their on-screen size at any zoom.
export type Mark =
  // node: the id of the node (and its page) this handwriting is part of.
  | { id: string; by: "you"; kind: "ink"; pts: Pt[]; s: number; node?: string }
  | { id: string; by: "you"; kind: "highlight"; pts: Pt[]; s: number }
  // Typed text; pts[0] is its top-left.
  | { id: string; by: "you"; kind: "text"; pts: Pt[]; text: string; s: number }
  // An imported picture or PDF page; pts are its top-left and bottom-right corners.
  // rot: degrees clockwise about its centre.
  | { id: string; by: "you"; kind: "image"; pts: Pt[]; href: string; s: number; rot?: number }
  // sources: web pages a note's reply drew on, shown as links under it.
  | { id: string; by: "tutor"; kind: TutorKind; pts: Pt[]; text: string; delay: number; s: number; sources?: Source[] };
export type Source = { title: string; url: string };
export type ImageMark = Extract<Mark, { kind: "image" }>;
export type Tool = "select" | "pen" | "highlighter" | "text" | "eraser" | "lasso" | "hand";

export const bounds = (pts: Pt[]) => {
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
};
