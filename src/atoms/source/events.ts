import { atom } from "jotai";
import { AppEvent } from "../../types/event";
import {
  createExclamationAddedPath,
  createRenamedPathToExcludeExtensionName,
} from "../../utils/files";
import { shouldHideCursorOnAppEvent } from "../../utils/event";
import { searchAtBrowser } from "../../utils/utils";
import { isCursorVisibleAtom, singleOrDoubleAtom } from "../app";
import { openingSourcePathWithoutExtension } from "./selectors";
import {
  moveNextPageAtom,
  movePrevPageAtom,
  moveNextSingleImageAtom,
  movePrevSingleImageAtom,
  moveFirstPageAtom,
  moveLastPageAtom,
  updatePageAtom,
} from "./page";
import { openNextSourceAtom, openPrevSourceAtom, openRandomSourceAtom } from "./navigation";
import { renameSourceAtom } from "./rename";

/**
 * 操作イベントを処理する atom
 */
export const handleAppEvent = atom(
  null,
  async (get, set, event: AppEvent | { event: AppEvent; payload: number | string }) => {
    const singleOrDouble = get(singleOrDoubleAtom);

    if (typeof event === "object") {
      if (event.event === AppEvent.RENAME_SOURCE) {
        const name = String(event.payload);
        await set(renameSourceAtom, (path) => createRenamedPathToExcludeExtensionName(path, name));
      }
      return;
    }

    // 一部イベントではカーソルを非表示にする
    if (shouldHideCursorOnAppEvent(event)) {
      set(isCursorVisibleAtom, false);
    }

    switch (event) {
      case AppEvent.MOVE_NEXT_PAGE: {
        if (singleOrDouble === "single") {
          await set(moveNextSingleImageAtom);
          break;
        }
        await set(moveNextPageAtom);
        break;
      }
      case AppEvent.MOVE_PREV_PAGE: {
        if (singleOrDouble === "single") {
          await set(movePrevSingleImageAtom);
          break;
        }
        await set(movePrevPageAtom);
        break;
      }
      case AppEvent.MOVE_NEXT_SINGLE_IMAGE: {
        await set(moveNextSingleImageAtom);
        break;
      }
      case AppEvent.MOVE_PREV_SINGLE_IMAGE: {
        await set(movePrevSingleImageAtom);
        break;
      }
      case AppEvent.MOVE_FIRST_PAGE: {
        await set(moveFirstPageAtom);
        break;
      }
      case AppEvent.MOVE_LAST_PAGE: {
        await set(moveLastPageAtom);
        break;
      }
      case AppEvent.SWITCH_NEXT_SOURCE: {
        await set(openNextSourceAtom);
        break;
      }
      case AppEvent.SWITCH_PREV_SOURCE: {
        await set(openPrevSourceAtom);
        break;
      }
      case AppEvent.SWITCH_RANDOM_SOURCE: {
        await set(openRandomSourceAtom);
        break;
      }
      case AppEvent.ADD_EXCLAMATION_MARK: {
        await set(renameSourceAtom, createExclamationAddedPath);
        break;
      }
      case AppEvent.SEARCH_FILE_NAME: {
        searchAtBrowser(get(openingSourcePathWithoutExtension));
        break;
      }
      case AppEvent.UPDATE_PAGE: {
        await set(updatePageAtom);
        break;
      }
    }
  },
);
