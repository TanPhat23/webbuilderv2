/** True when a key event comes from somewhere the user is typing text. */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!target) return false;
  const t = target as { tagName?: string; isContentEditable?: boolean };
  return (
    t.isContentEditable === true ||
    t.tagName === "INPUT" ||
    t.tagName === "TEXTAREA" ||
    t.tagName === "SELECT"
  );
}

type KeyLike = { key: string; metaKey: boolean; ctrlKey: boolean; altKey?: boolean; shiftKey?: boolean };

/** Editor-chrome shortcuts: ⌘\ panel, ⌘. inspector, ⌘J code, ⌘K pages, ⌘0/⌘1/⌘+/⌘- zoom, C comment mode, ? help. */
export function isChromeShortcut(e: KeyLike): boolean {
  const mod = e.metaKey || e.ctrlKey;
  if (mod) {
    return (
      e.key === "\\" ||
      e.key === "." ||
      e.key === "k" ||
      e.key.toLowerCase() === "j" ||
      e.key === "0" ||
      e.key === "1" ||
      e.key === "=" ||
      e.key === "+" ||
      e.key === "-" ||
      e.key === "_"
    );
  }
  if (e.altKey || e.shiftKey) return e.key === "?";
  return e.key === "?" || e.key.toLowerCase() === "c";
}
