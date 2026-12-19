import { atom } from "jotai";
import { atomWithLazy } from "jotai/utils";
import { sameShortcut } from "../utils/keyboard";
import { getHorizontalSwitchEvent } from "../utils/event";
import { type KeyboardConfig } from "../types/config";
import { AppEvent } from "../types/event";

/**
 * 右開きでのデフォルトのキーボード操作
 */
export const DEFAULT_KEYBOARD_CONFIG: readonly KeyboardConfig[] = [
  {
    key: "ArrowLeft",
    ctrl: false,
    alt: false,
    meta: false,
    shift: false,
    isHorizontalSwitch: true,
    event: AppEvent.MOVE_NEXT_PAGE,
  },
  {
    key: "ArrowRight",
    ctrl: false,
    alt: false,
    meta: false,
    shift: false,
    isHorizontalSwitch: true,
    event: AppEvent.MOVE_PREV_PAGE,
  },
  {
    key: "ArrowLeft",
    ctrl: false,
    alt: false,
    meta: false,
    shift: true,
    isHorizontalSwitch: true,
    event: AppEvent.MOVE_NEXT_SINGLE_IMAGE,
  },
  {
    key: "ArrowRight",
    ctrl: false,
    alt: false,
    meta: false,
    shift: true,
    isHorizontalSwitch: true,
    event: AppEvent.MOVE_PREV_SINGLE_IMAGE,
  },
  {
    key: "ArrowDown",
    ctrl: false,
    alt: false,
    meta: false,
    shift: false,
    event: AppEvent.SWITCH_NEXT_SOURCE,
  },
  {
    key: "ArrowUp",
    ctrl: false,
    alt: false,
    meta: false,
    shift: false,
    event: AppEvent.SWITCH_PREV_SOURCE,
  },
  {
    key: "r",
    ctrl: false,
    alt: false,
    meta: false,
    shift: false,
    event: AppEvent.SWITCH_RANDOM_SOURCE,
  },
  {
    key: "Home",
    ctrl: false,
    alt: false,
    meta: false,
    shift: false,
    isHorizontalSwitch: true,
    event: AppEvent.MOVE_LAST_PAGE,
  },
  {
    key: "ArrowLeft",
    ctrl: false,
    alt: false,
    meta: true,
    shift: false,
    isHorizontalSwitch: true,
    event: AppEvent.MOVE_LAST_PAGE,
  },
  {
    key: "End",
    ctrl: false,
    alt: false,
    meta: false,
    shift: false,
    isHorizontalSwitch: true,
    event: AppEvent.MOVE_FIRST_PAGE,
  },
  {
    key: "ArrowRight",
    ctrl: false,
    alt: false,
    meta: true,
    shift: false,
    isHorizontalSwitch: true,
    event: AppEvent.MOVE_FIRST_PAGE,
  },
  {
    key: " ",
    ctrl: false,
    alt: false,
    meta: false,
    shift: false,
    event: AppEvent.MOVE_NEXT_PAGE,
  },
  {
    key: " ",
    ctrl: false,
    alt: false,
    meta: false,
    shift: true,
    event: AppEvent.MOVE_PREV_PAGE,
  },
  {
    key: "!",
    ctrl: false,
    alt: false,
    meta: false,
    shift: true,
    event: AppEvent.ADD_EXCLAMATION_MARK,
  },
  {
    key: "Enter",
    ctrl: false,
    alt: false,
    meta: false,
    shift: false,
    event: AppEvent.OPEN_RENAME_VIEW,
  },
  {
    key: "f",
    ctrl: false,
    alt: false,
    meta: false,
    shift: false,
    event: AppEvent.SEARCH_FILE_NAME,
  },
];

const STORAGE_KEY = "magv.keyboard.v1";

// 同じ操作に複数のキーがあるため、初期設定の各行を独立した割り当てとして保存する。
function validBinding(value: unknown, index: number): value is KeyboardConfig {
  if (!value || typeof value !== "object") return false;
  const row = value as Partial<KeyboardConfig>;
  return (
    row.event === DEFAULT_KEYBOARD_CONFIG[index].event &&
    typeof row.key === "string" &&
    typeof row.ctrl === "boolean" &&
    typeof row.alt === "boolean" &&
    typeof row.meta === "boolean" &&
    typeof row.shift === "boolean" &&
    (row.isHorizontalSwitch === undefined || typeof row.isHorizontalSwitch === "boolean")
  );
}

const storedKeyboardAtom = atomWithLazy((): readonly KeyboardConfig[] => {
  try {
    const rows: unknown = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "null");
    if (
      Array.isArray(rows) &&
      rows.length === DEFAULT_KEYBOARD_CONFIG.length &&
      rows.every(validBinding)
    ) {
      return rows;
    }
  } catch {
    // 保存データが読めなくても既定の操作は使えるようにする。
  }
  return DEFAULT_KEYBOARD_CONFIG;
});

export const keyboardConfigAtom = atom(
  (get) => get(storedKeyboardAtom),
  (_, set, rows: readonly KeyboardConfig[]) => {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(rows));
    set(storedKeyboardAtom, rows);
  },
);

export function canReverse(row: KeyboardConfig) {
  return getHorizontalSwitchEvent(row.event) !== row.event;
}

export function hasConflict(rows: readonly KeyboardConfig[], index: number, next: KeyboardConfig) {
  return next.key !== "" && rows.some((row, i) => i !== index && sameShortcut(row, next));
}
