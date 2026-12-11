// The largest request bodies the model-calling routes read, so an oversized request is cut off, not held in memory.
// A tutor question carries the page picture, a circled close-up, the conversation and the page tree's notes;
// the limits on each of those (tutor-body.ts) add up to well under this.
export const MAX_TUTOR_BODY = 16_000_000;
// A notes request: one page picture (3 MB at most) and the page's conversation.
export const MAX_NOTES_BODY = 10_000_000;
