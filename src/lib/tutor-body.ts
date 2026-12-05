// What the browser sends with a question (or a context count), and checking it before any API call.
import type { Turn } from "./pages";

export type TutorBody = {
  said: string;
  image: string;
  focus?: string;
  width: number;
  height: number;
  view: { k: number; x: number; y: number };
  history: Turn[];
};

// Fitting a conversation counts tokens once per dropped exchange, so the conversation is capped: far
// more than fits in 40,000 tokens, but bounded.
export const MAX_TURNS = 200;
const MAX_HISTORY_CHARS = 500_000;

// A plain-language problem with the body, or null when it's usable.
export function bodyProblem(b: Partial<TutorBody> | null): string | null {
  if (!b || typeof b.image !== "string" || !Array.isArray(b.history)) return "Missing page snapshot.";
  if (![b.view?.k, b.view?.x, b.view?.y].every(Number.isFinite)) return "Missing page view.";
  if (b.image.length + (b.focus?.length ?? 0) > 3_000_000) return "The page snapshot is too large.";
  if (b.history.length > MAX_TURNS) return "The conversation is too long to send.";
  let chars = 0;
  for (const t of b.history as unknown[]) {
    const turn = t as Partial<Turn> | null;
    if (!turn || (turn.role !== "user" && turn.role !== "assistant") || typeof turn.content !== "string") {
      return "The conversation is malformed.";
    }
    chars += turn.content.length;
  }
  if (chars > MAX_HISTORY_CHARS) return "The conversation is too long to send.";
  return null;
}
