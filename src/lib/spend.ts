// What the tutor and the notes writer have spent, against the demo cap. Server only.
// globalThis, because Next can load each route in its own bundle (see change-store.ts).

// USD per million tokens [input, output]; thinking tokens bill as output.
const PRICES: Record<string, [number, number]> = {
  "claude-opus-5-5": [4, 20],
  "claude-sonnet-5-5": [2, 10],
  "claude-haiku-5-5": [0.1, 0.5],
};
export const SEARCH_USD = 0.01; // $10 per 1,000 web searches
export const CAP_USD = Number(process.env.TUTOR_BUDGET_USD ?? 2);
const store = globalThis as { spentUsd?: number };

export const overBudget = () => (store.spentUsd ?? 0) >= CAP_USD;
export const budgetMessage = () => `The $${CAP_USD.toFixed(2)} demo budget is used up. Restart the server or raise TUTOR_BUDGET_USD.`;

// Adds a call's cost and returns it.
export function charge(model: string, usage: { input_tokens: number; output_tokens: number }, searches = 0): number {
  const [pin, pout] = PRICES[model] ?? PRICES["claude-opus-5-5"];
  const usd = (usage.input_tokens * pin + usage.output_tokens * pout) / 1e6 + searches * SEARCH_USD;
  store.spentUsd = (store.spentUsd ?? 0) + usd;
  return usd;
}
export const spent = () => store.spentUsd ?? 0;
