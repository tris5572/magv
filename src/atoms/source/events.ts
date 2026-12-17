import { atom } from "jotai";
import { AppEvent, type AppCommand, type SimpleAppEvent } from "../../types/event";
import {
  createExclamationAddedPath,
  createRenamedPathToExcludeExtensionName,
} from "../../utils/files";
import { shouldHideCursorOnAppEvent } from "../../utils/event";
import { searchAtBrowser } from "../../utils/utils";
import {
  isMagnifierEnabledAtom,
  isOpeningRenameViewAtom,
  isCursorVisibleAtom,
  singleOrDoubleAtom,
} from "../app";
import { openFileAtom } from "./open";
import { revealInFinderAtom } from "./finder";
import { archiveSortShortcutAtom, canRunArchiveSort, currentArchiveSortRowsAtom } from "./sorting";
import { appModeAtom, openingSourcePathWithoutExtension } from "./selectors";
import {
  moveIndexAtom,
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
export const handleAppEvent = atom(null, async (get, set, event: AppCommand) => {
  if (typeof event === "object") {
    switch (event.event) {
      case AppEvent.OPEN_FILE:
        return set(openFileAtom, event.payload);
      case AppEvent.MOVE_INDEX:
        return set(moveIndexAtom, { index: event.payload });
      case AppEvent.SORT_ARCHIVE:
        if (get(isOpeningRenameViewAtom)) return;
        if (typeof event.payload === "string" || !event.payload.action)
          return set(archiveSortShortcutAtom, event.payload);
        if (!canRunArchiveSort(get) || !get(currentArchiveSortRowsAtom)?.includes(event.payload))
          return;
        return set(handleSimpleEventAtom, event.payload.action);
      case AppEvent.RENAME_SOURCE:
        set(isOpeningRenameViewAtom, false);
        return set(renameSourceAtom, (path) =>
          createRenamedPathToExcludeExtensionName(path, event.payload),
        );
    }
    event satisfies never;
    return;
  }
  return set(handleSimpleEventAtom, event);
});

const handleSimpleEventAtom = atom(null, async (get, set, event: SimpleAppEvent) => {
  const singleOrDouble = get(singleOrDoubleAtom);
  // 一部イベントではカーソルを非表示にする
  if (shouldHideCursorOnAppEvent(event)) {
    set(isCursorVisibleAtom, false);
  }

  switch (event) {
    case AppEvent.OPEN_RENAME_VIEW:
      if (get(appModeAtom) === "archive")
        set(isOpeningRenameViewAtom, !get(isOpeningRenameViewAtom));
      break;
    case AppEvent.CLOSE_RENAME_VIEW:
      set(isOpeningRenameViewAtom, false);
      break;
    case AppEvent.TOGGLE_MAGNIFIER:
      set(isMagnifierEnabledAtom, !get(isMagnifierEnabledAtom));
      break;
    case AppEvent.REVEAL_IN_FINDER:
      await set(revealInFinderAtom);
      break;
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
      await searchAtBrowser(get(openingSourcePathWithoutExtension));
      break;
    }
    case AppEvent.UPDATE_PAGE: {
      await set(updatePageAtom);
      break;
    }
    default:
      event satisfies never;
  }
});
