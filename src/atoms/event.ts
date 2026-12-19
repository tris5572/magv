import { atom, type Getter } from "jotai";
import { AppViewMode } from "../types/app";
import { sameShortcut, shortcutFromEvent } from "../utils/keyboard";
import { AppEvent, type AppCommand } from "../types/event";
import { archiveSortKeyFromEvent } from "../utils/archiveSortShortcut";
import { getHorizontalSwitchEvent } from "../utils/event";
import { appViewMode, isOpeningRenameViewAtom, pageDirectionAtom } from "./app";
import { keyboardConfigAtom } from "./config";
import { logErrorAtom } from "./log";
import { currentArchiveSortRowsAtom, handleAppEvent } from "./source";

type EventInput = KeyboardEvent | MouseEvent | WheelEvent | AppCommand;

/** 画面、メニュー、ショートカットで実行条件と失敗時の通知を共有する。 */
export const handleEventAtom = atom(null, async (get, set, input: EventInput) => {
  if (get(appViewMode) === AppViewMode.Setting && input !== AppEvent.UPDATE_PAGE) return;

  let command: AppCommand | undefined;
  try {
    command = resolveCommand(get, input);
    if (!command) return;
    await set(handleAppEvent, command);
  } catch (error) {
    const event =
      typeof command === "string"
        ? command
        : command?.event === AppEvent.SORT_ARCHIVE && typeof command.payload !== "string"
          ? command.payload.action
          : command?.event;
    set(logErrorAtom, error, failureMessage(event));
  }
});

function resolveCommand(get: Getter, input: EventInput): AppCommand | undefined {
  if (typeof input === "string" || "event" in input) return input;
  if ("key" in input) {
    if (get(isOpeningRenameViewAtom) || !canUseShortcut(input)) return;
    const key = archiveSortKeyFromEvent(input);
    // 取り消しと割り当て済みの振り分けキーは通常のキー設定より優先する。
    const row = key ? get(currentArchiveSortRowsAtom)?.find((item) => item.key === key) : undefined;
    const payload = key === "0" ? key : row;
    if (payload && (payload === "0" || payload.destination || payload.action)) {
      if (input.repeat) return;
      input.preventDefault();
      return { event: AppEvent.SORT_ARCHIVE, payload };
    }
    const shortcut = shortcutFromEvent(input);
    if (!shortcut) return;
    const binding = get(keyboardConfigAtom).find((item) => sameShortcut(item, shortcut));
    if (!binding) return;
    input.preventDefault();
    return binding.isHorizontalSwitch && get(pageDirectionAtom) === "right"
      ? getHorizontalSwitchEvent(binding.event)
      : binding.event;
  }
  if ("deltaY" in input) {
    if (input.deltaY > 0) return AppEvent.MOVE_NEXT_PAGE;
    if (input.deltaY < 0) return AppEvent.MOVE_PREV_PAGE;
    return;
  }
  if (input.button === 1) return AppEvent.TOGGLE_MAGNIFIER;
}

function failureMessage(event: AppEvent | undefined): string {
  switch (event) {
    case AppEvent.OPEN_FILE:
    case AppEvent.SWITCH_NEXT_SOURCE:
    case AppEvent.SWITCH_PREV_SOURCE:
    case AppEvent.SWITCH_RANDOM_SOURCE:
      return "ファイルを開けなかった";
    case AppEvent.RENAME_SOURCE:
    case AppEvent.ADD_EXCLAMATION_MARK:
      return "名前を変更できなかった";
    case AppEvent.SEARCH_FILE_NAME:
      return "ブラウザで検索できなかった";
    case AppEvent.MOVE_INDEX:
    case AppEvent.MOVE_NEXT_PAGE:
    case AppEvent.MOVE_PREV_PAGE:
    case AppEvent.MOVE_NEXT_SINGLE_IMAGE:
    case AppEvent.MOVE_PREV_SINGLE_IMAGE:
    case AppEvent.MOVE_FIRST_PAGE:
    case AppEvent.MOVE_LAST_PAGE:
    case AppEvent.UPDATE_PAGE:
      return "ページを表示できなかった";
    default:
      return "操作を実行できなかった";
  }
}

function canUseShortcut(event: KeyboardEvent): boolean {
  if (event.isComposing || event.defaultPrevented) return false;
  const target = event.target;
  return !(
    typeof HTMLElement !== "undefined" &&
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      target.closest("input, textarea, select") ||
      ((event.key === "Enter" || event.key === " ") && target.closest("button")))
  );
}
