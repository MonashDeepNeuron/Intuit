// A per-session store held in server memory, bounded by bytes rather than by count, so no one session, and no
// number of sessions, can grow it past its limits. Each entry belongs to a session (the browser's cookie) and a key
// (a page id); one session can't read another's entries. Past a limit, the least recently set entries go first:
// the session's own when it is over its share, anyone's when the whole store is over.
export type Limits = {
  maxEntryBytes: number; // larger entries are refused
  maxSessionBytes: number; // one session's share
  maxBytes: number; // the whole store
  maxEntries: number; // the whole store, so many tiny entries can't add up
};

// Each entry costs at least this much: the key, the map slot and the bookkeeping.
export const ENTRY_OVERHEAD = 256;

type Entry<T> = { session: string; value: T; bytes: number };

export class BoundedStore<T> {
  private entries = new Map<string, Entry<T>>(); // insertion order = least recently set first
  private sessionBytes = new Map<string, number>();
  private total = 0;
  readonly limits: Limits;
  private size: (value: T) => number;

  constructor(limits: Limits, size: (value: T) => number) {
    this.limits = limits;
    this.size = size;
  }

  get(session: string, key: string): T | null {
    return this.entries.get(slot(session, key))?.value ?? null;
  }

  // Stores the value, or clears the key when it is null. False when the value is too large to keep.
  set(session: string, key: string, value: T | null): boolean {
    this.remove(slot(session, key));
    if (value === null) return true;
    const bytes = this.size(value) + ENTRY_OVERHEAD;
    if (bytes > this.limits.maxEntryBytes || bytes > this.limits.maxSessionBytes) return false;
    this.entries.set(slot(session, key), { session, value, bytes });
    this.total += bytes;
    this.sessionBytes.set(session, (this.sessionBytes.get(session) ?? 0) + bytes);
    while ((this.sessionBytes.get(session) ?? 0) > this.limits.maxSessionBytes) this.remove(this.oldestOf(session)!);
    while (this.total > this.limits.maxBytes || this.entries.size > this.limits.maxEntries) this.remove(this.entries.keys().next().value!);
    return true;
  }

  stats() {
    return { entries: this.entries.size, bytes: this.total, sessions: this.sessionBytes.size };
  }

  private oldestOf(session: string) {
    for (const [k, e] of this.entries) if (e.session === session) return k;
    return null;
  }

  private remove(k: string) {
    const e = this.entries.get(k);
    if (!e) return;
    this.entries.delete(k);
    this.total -= e.bytes;
    const left = (this.sessionBytes.get(e.session) ?? 0) - e.bytes;
    if (left > 0) this.sessionBytes.set(e.session, left);
    else this.sessionBytes.delete(e.session);
  }
}

// A NUL can't appear in a session id or a page id that passed the routes' checks, so the two parts can't run together.
const slot = (session: string, key: string) => `${session}\u0000${key}`;
