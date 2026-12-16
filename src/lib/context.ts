// How much of the tutor's context a question uses, and fitting the conversation under the limit.
import type { Turn } from "./pages";

export const CONTEXT_LIMIT = 40_000;
// Rough tokens for the instructions, page picture and close-up, used only when counting fails.
const RESERVED = 10_000;

// Leaves out the oldest exchanges, a question with its answer, until the request fits. `count` gives the
// whole request's tokens for a given conversation; fewer turns never count more, so this binary-searches
// (a handful of counts for any length). Null when even no conversation fits. If counting fails, the
// question still goes: the newest turns that fit a rough estimate (4 characters a token), tokens null.
export async function fitTurns(
  turns: Turn[],
  count: (t: Turn[]) => Promise<number>,
): Promise<{ turns: Turn[]; tokens: number | null } | null> {
  // Where the kept turns may start: at a question, or after everything.
  const starts: number[] = [];
  for (let i = 0; i < turns.length; i += 2) starts.push(i);
  starts.push(turns.length);
  try {
    const fits = async (i: number) => {
      const tokens = await count(turns.slice(starts[i]));
      return tokens <= CONTEXT_LIMIT ? tokens : null;
    };
    let lo = 0;
    let hi = starts.length - 1;
    let best: { i: number; tokens: number } | null = null;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const tokens = await fits(mid);
      if (tokens === null) lo = mid + 1;
      else {
        best = { i: mid, tokens };
        hi = mid - 1;
      }
    }
    return best && { turns: turns.slice(starts[best.i]), tokens: best.tokens };
  } catch {
    let chars = 0;
    let from = turns.length;
    for (let i = turns.length - 1; i >= 0; i--) {
      chars += turns[i].content.length;
      if (chars / 4 > CONTEXT_LIMIT - RESERVED) break;
      if (turns[i].role === "user") from = i;
    }
    return { turns: turns.slice(from), tokens: null };
  }
}
