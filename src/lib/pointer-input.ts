import type { Pt } from "./marks.ts";
import type { View } from "./view.ts";

type PointerSample = { clientX: number; clientY: number; pressure: number };
type SampledPointer = PointerSample & {
  pointerType: string;
  getCoalescedEvents?: () => readonly PointerSample[];
};

export function pointerSamples(event: SampledPointer, rect: { left: number; top: number }, view: View): Pt[] {
  const coalesced = event.getCoalescedEvents?.();
  const samples = coalesced?.length ? coalesced : [event];
  return samples.map(({ clientX, clientY, pressure }) => ({
    x: (clientX - rect.left - view.x) / view.k,
    y: (clientY - rect.top - view.y) / view.k,
    p: event.pointerType === "pen" ? pressure : 0.5,
  }));
}

// Give a pen priority over incidental touch. Two touch contacts still reach the normal pinch handler.
export function penContactAction(incoming: string, active: Iterable<{ pointerType: string }>): "ignore" | "take-over" | "track" {
  if (incoming === "touch") {
    for (const contact of active) if (contact.pointerType === "pen") return "ignore";
  } else if (incoming === "pen") {
    const contacts = Array.from(active);
    if (contacts.length && contacts.every((contact) => contact.pointerType === "touch")) return "take-over";
  }
  return "track";
}
