// What the browser sends with a question (or a context count), and checking it before any API call.
import type { Turn } from "./pages";
import type { TreeNode } from "./tree-context";

export type TutorBody = {
  said: string;
  image: string;
  focus?: string;
  width: number;
  height: number;
  view: { k: number; x: number; y: number };
  history: Turn[];
  pageId: string; // the page asked from, for its changes and its place in the tree
  tree: TreeNode[]; // notes of every living page
};

// Only the newest turns are sent: far more than fits in 40,000 tokens, but bounded, so fitting the
// conversation stays quick. A body over ten times that is refused outright.
export const MAX_TURNS = 200;
const MAX_HISTORY_CHARS = 500_000;
const MAX_TREE = 500;
const MAX_TREE_CHARS = 400_000;

// The newest turns within both caps, starting with a question.
export function recentTurns(history: Turn[]): Turn[] {
  let chars = 0;
  let from = history.length;
  while (from > 0 && history.length - from < MAX_TURNS) {
    chars += history[from - 1].content.length;
    if (chars > MAX_HISTORY_CHARS) break;
    from--;
  }
  while (from < history.length && history[from].role !== "user") from++;
  return history.slice(from);
}

// A plain-language problem with the body, or null when it's usable.
export function bodyProblem(b: Partial<TutorBody> | null): string | null {
  if (!b || typeof b.image !== "string" || !Array.isArray(b.history)) return "Missing page snapshot.";
  if (typeof b.pageId !== "string" || !b.pageId || b.pageId.length > 64) return "Missing page id.";
  if (![b.view?.k, b.view?.x, b.view?.y].every(Number.isFinite)) return "Missing page view.";
  if (b.image.length + (b.focus?.length ?? 0) > 3_000_000) return "The page snapshot is too large.";
  if (b.history.length > MAX_TURNS * 10) return "The conversation is too long to send.";
  let chars = 0;
  for (const t of b.history as unknown[]) {
    const turn = t as Partial<Turn> | null;
    if (!turn || (turn.role !== "user" && turn.role !== "assistant") || typeof turn.content !== "string") {
      return "The conversation is malformed.";
    }
    chars += turn.content.length;
  }
  if (chars > MAX_HISTORY_CHARS * 10) return "The conversation is too long to send.";
  return treeProblem(b.tree);
}

function treeProblem(tree: unknown): string | null {
  if (tree === undefined) return null; // older callers: no tree
  if (!Array.isArray(tree)) return "The page tree is malformed.";
  if (tree.length > MAX_TREE) return "The page tree is too large to send.";
  let chars = 0;
  for (const n of tree as Partial<TreeNode>[]) {
    const fields = [n?.id, n?.title, n?.line, n?.summary];
    if (!fields.every((f) => typeof f === "string") || (n.parent !== null && typeof n.parent !== "string")) return "The page tree is malformed.";
    chars += fields.reduce((sum, f) => sum + (f as string).length, 0);
  }
  if (chars > MAX_TREE_CHARS) return "The page tree is too large to send.";
  return null;
}
