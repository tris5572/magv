const MODIFIERS = [
  { flag: "ctrlKey", token: "ctrl", symbol: "⌃" },
  { flag: "altKey", token: "alt", symbol: "⌥" },
  { flag: "shiftKey", token: "shift", symbol: "⇧" },
  { flag: "metaKey", token: "meta", symbol: "⌘" },
] as const;

// 振り分けの取り消しキーと、appMenu.ts の macOS ネイティブメニューの組み合わせ。
const RESERVED_SHORTCUTS = new Set([
  "0",
  "meta+a",
  "meta+c",
  "meta+h",
  "meta+m",
  "meta+o",
  "meta+q",
  "meta+v",
  "meta+w",
  "meta+x",
  "meta+z",
  "alt+meta+h",
  "shift+meta+z",
  "ctrl+meta+f",
]);

const isPrimaryKey = (key: string | undefined): key is string => /^[a-z0-9]$/i.test(key ?? "");

export function normalizeArchiveSortKey(shortcut: string) {
  const parts = shortcut.toLowerCase().split("+");
  const key = parts.pop();
  if (!isPrimaryKey(key)) return undefined;

  const modifiers = MODIFIERS.filter(({ token }) => parts.includes(token));
  if (parts.length !== modifiers.length) return undefined;
  const normalized = [...modifiers.map(({ token }) => token), key].join("+");
  return RESERVED_SHORTCUTS.has(normalized) ? undefined : normalized;
}

type ShortcutInput = Pick<KeyboardEvent, "key" | "code" | (typeof MODIFIERS)[number]["flag"]>;

export function archiveSortKeyFromEvent(event: ShortcutInput) {
  const modifiers = MODIFIERS.filter(({ flag }) => event[flag]);
  // Shift や Option で記号・デッドキーになる場合は、元の英数字キーを使う。
  let key = event.key;
  if (!isPrimaryKey(key) && modifiers.length > 0) {
    const match = /^(?:Key([A-Z])|(?:Digit|Numpad)([0-9]))$/.exec(event.code);
    key = match?.[1] ?? match?.[2] ?? "";
  }
  if (!isPrimaryKey(key)) return undefined;

  return [...modifiers.map(({ token }) => token), key.toLowerCase()].join("+");
}

export function formatArchiveSortKey(shortcut: string) {
  const parts = shortcut.split("+");
  const key = parts.pop() ?? "";
  const symbols = MODIFIERS.filter(({ token }) => parts.includes(token))
    .map(({ symbol }) => symbol)
    .join("");
  return symbols ? symbols + key.toUpperCase() : key;
}
