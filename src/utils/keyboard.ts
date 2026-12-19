import type { KeyboardConfig } from "../types/config";
import { archiveSortKeyFromEvent, normalizeArchiveSortKey } from "./archiveSortShortcut";

type KeyInput = Pick<KeyboardEvent, "key" | "code" | "altKey" | "ctrlKey" | "metaKey" | "shiftKey">;
type Shortcut = Omit<KeyboardConfig, "event" | "isHorizontalSwitch">;

const ignored = new Set([
  "Shift",
  "Meta",
  "Control",
  "Alt",
  "CapsLock",
  "AltGraph",
  "Fn",
  "Process",
  "Unidentified",
  "Tab",
  "Escape",
]);

export function shortcutFromEvent(input: KeyInput): Shortcut | undefined {
  if (!input.key || ignored.has(input.key)) return;
  let key = input.key;
  if (key === "Dead") {
    if (!/^Key[A-Z]$/.test(input.code)) return;
    key = input.code;
  }
  return {
    key: /^[A-Z]$/.test(key) ? key.toLowerCase() : key,
    ctrl: input.ctrlKey,
    meta: input.metaKey,
    shift: input.shiftKey,
    alt: Boolean(input.altKey),
  };
}

export function isReserved(input: KeyInput) {
  const key = archiveSortKeyFromEvent(input);
  return (key && !normalizeArchiveSortKey(key)) || (input.metaKey && input.key === ",");
}

export function sameShortcut(a: Shortcut, b: Shortcut) {
  return (
    a.key === b.key &&
    a.ctrl === b.ctrl &&
    a.meta === b.meta &&
    a.shift === b.shift &&
    a.alt === b.alt
  );
}

const names = new Map(
  Object.entries({
    ArrowLeft: "←",
    ArrowRight: "→",
    ArrowUp: "↑",
    ArrowDown: "↓",
    " ": "Space",
  }),
);

export function formatShortcut({ key, ctrl, alt, shift, meta }: Shortcut) {
  if (!key) return "";
  const prefix = (ctrl ? "⌃" : "") + (alt ? "⌥" : "") + (shift ? "⇧" : "") + (meta ? "⌘" : "");
  return prefix + (names.get(key) ?? (/^Key[A-Z]$/.test(key) ? key.slice(3) : key));
}
