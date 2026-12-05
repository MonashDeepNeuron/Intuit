// How much of the tutor's context a question uses, and fitting the conversation under the limit.
import type { Turn } from "./pages";

export const CONTEXT_LIMIT = 40_000;

// Drops the oldest exchanges, a question with its answer, until the request fits. `count` gives the
// whole request's tokens for a given conversation. Null when even no conversation is over the limit.
export async function fitTurns(turns: Turn[], count: (t: Turn[]) => Promise<number>): Promise<{ turns: Turn[]; tokens: number } | null> {
  for (let drop = 0; drop <= turns.length; drop += 2) {
    const kept = turns.slice(drop);
    const tokens = await count(kept);
    if (tokens <= CONTEXT_LIMIT) return { turns: kept, tokens };
  }
  return null;
}
