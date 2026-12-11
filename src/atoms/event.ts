import { atom } from "jotai";
import { AppViewMode } from "../types/app";
import { type KeyboardConfig } from "../types/config";
import { AppEvent } from "../types/event";
import { getHorizontalSwitchEvent } from "../utils/event";
import {
  appViewMode,
  isOpeningRenameViewAtom,
  isMagnifierEnabledAtom,
  appModeAtom,
  pageDirectionAtom,
} from "./app";
import { getArchiveSortDestination, normalizeArchiveSortKey } from "./archiveSorting";
import { keyboardConfigAtom } from "./config";
import { archiveSortShortcutAtom, currentArchiveSortRowsAtom, handleAppEvent } from "./source";

/**
 * イベントを処理する atom
 *
 * ユーザー操作や、実行したいイベントそのものを渡すことで、イベントを発行する。
 *
 * TODO: 必要に応じて payload を受け取れるようにする
 */
export const handleEventAtom = atom<
  null,
  [KeyboardEvent | MouseEvent | WheelEvent | AppEvent],
  void
>(null, async (get, set, event) => {
  if (get(appViewMode) === AppViewMode.Setting && event !== AppEvent.UPDATE_PAGE) return;

  const keyboardConfig = get(keyboardConfigAtom);
  const openingRenameView = get(isOpeningRenameViewAtom);
  const isMagnifierEnabled = get(isMagnifierEnabledAtom);
  const appMode = get(appModeAtom);
  const pageDirection = get(pageDirectionAtom);

  if (event instanceof KeyboardEvent) {
    const sortKey = event.key === "0" ? "0" : normalizeArchiveSortKey(event.key);
    if (
      sortKey &&
      (sortKey === "0" || getArchiveSortDestination(get(currentArchiveSortRowsAtom), sortKey))
    ) {
      if (!openingRenameView && canSortWithShortcut(event)) {
        event.preventDefault();
        await set(archiveSortShortcutAtom, sortKey);
      }
      return;
    }

    const ev = convertKeyboardEvent(event, keyboardConfig, pageDirection);
    if (ev) {
      if (ev === AppEvent.OPEN_RENAME_VIEW && appMode === "archive") {
        // 画像表示モードのときはリネームビューを表示しない
        set(isOpeningRenameViewAtom, !openingRenameView);
      } else {
        await set(handleAppEvent, ev);
      }
    }
  } else if (event instanceof WheelEvent) {
    // TODO: ホイールイベントはページ移動のみに決め打ちしているので、カスタマイズ可能にする
    if (0 < event.deltaY) {
      await set(handleAppEvent, AppEvent.MOVE_NEXT_PAGE);
    } else if (event.deltaY < 0) {
      await set(handleAppEvent, AppEvent.MOVE_PREV_PAGE);
    }
  } else if (event instanceof MouseEvent) {
    // ホイールがクリックされたときは、ルーペの有効/無効を切り替える
    if (event.button === 1) {
      set(isMagnifierEnabledAtom, !isMagnifierEnabled);
    }
  } else {
    // ここでは AppEvent に絞り込まれているので、渡されたイベントを直接実行する
    await set(handleAppEvent, event);
  }
});

function canSortWithShortcut(event: KeyboardEvent): boolean {
  if (event.repeat || event.isComposing || event.defaultPrevented) return false;
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return false;
  const target = event.target;
  return !(
    target instanceof HTMLElement &&
    (target.isContentEditable || target.closest("input, textarea, select"))
  );
}

/**
 * キーボード操作をイベントへ変換する
 *
 * 変換できなかったときは undefined を返す
 */
function convertKeyboardEvent(
  input: KeyboardEvent,
  config: KeyboardConfig[],
  pageDirection: "left" | "right",
): AppEvent | undefined {
  for (const c of config) {
    if (
      input.key === c.key &&
      input.ctrlKey === c.ctrl &&
      input.shiftKey === c.shift &&
      input.metaKey === c.meta
    ) {
      const ev = c.event;
      // 左右反転
      if (pageDirection === "right" && c.isHorizontalSwitch) {
        return getHorizontalSwitchEvent(ev);
      } else {
        return ev;
      }
    }
  }
  return undefined;
}
