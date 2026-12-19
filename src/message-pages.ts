import type { Message } from "@charoo/contracts";

export type MessagePage = { messages: Message[]; next: string | null };

// Refresh returns only the newest page. Keep older pages the user already
// loaded (and their cursor) when the new page still overlaps them; a gap means
// too much changed, so fall back to the newest page alone.
export function mergeLatest(
  shown: MessagePage,
  latest: MessagePage,
): MessagePage {
  if (!latest.next) return latest;
  const ids = new Set(latest.messages.map((m) => m.id));
  const overlap = shown.messages.findIndex((m) => ids.has(m.id));
  if (overlap <= 0) return latest;
  return {
    messages: [...shown.messages.slice(0, overlap), ...latest.messages],
    next: shown.next,
  };
}

// Prepend an older page, ignoring messages already shown (double clicks).
export function prependOlder(
  shown: MessagePage,
  older: MessagePage,
): MessagePage {
  const ids = new Set(shown.messages.map((m) => m.id));
  return {
    messages: [
      ...older.messages.filter((m) => !ids.has(m.id)),
      ...shown.messages,
    ],
    next: older.next,
  };
}
