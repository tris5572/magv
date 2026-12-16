import "./source/testSetup";
import { createStore } from "jotai";
import { moveArchive } from "../api/archive";
import { rename } from "../api/filesystem";
import { revealItemInDir } from "../api/opener";
import { AppViewMode } from "../types/app";
import { AppEvent } from "../types/event";
import { extractArchiveImages } from "../utils/archive";
import { getPathKind, createRenamedPathToExcludeExtensionName } from "../utils/files";
import { getImageOrientation, searchAtBrowser } from "../utils/utils";
import {
  appViewMode,
  isOpeningRenameViewAtom,
  isMagnifierEnabledAtom,
  singleOrDoubleAtom,
  pageDirectionAtom,
} from "./app";
import { archiveSortErrorAtom, setArchiveSortRowsAtom } from "./archiveSorting";
import { handleEventAtom } from "./event";
import { logMessageAtom } from "./log";
import { currentArchiveSortRowsAtom, openingImageIndexAtom, viewingImageAtom } from "./source";

const open = { event: AppEvent.OPEN_FILE, payload: "/books/a.zip" } as const;

test("設定中は表示更新だけを許可する", async () => {
  const store = createStore();
  await store.set(handleEventAtom, open);
  expect(store.get(viewingImageAtom)?.type).toBe("double");
  store.set(appViewMode, AppViewMode.Setting);
  await store.set(handleEventAtom, open);
  await store.set(handleEventAtom, AppEvent.REVEAL_IN_FINDER);
  await store.set(handleEventAtom, { event: AppEvent.MOVE_INDEX, payload: 2 });
  await store.set(handleEventAtom, { button: 1 } as MouseEvent);
  expect(getPathKind).toHaveBeenCalledTimes(1);
  expect(revealItemInDir).not.toHaveBeenCalled();
  expect(store.get(openingImageIndexAtom)).toBe(0);
  expect(store.get(isMagnifierEnabledAtom)).toBe(false);
  store.set(singleOrDoubleAtom, "single");
  await store.set(handleEventAtom, AppEvent.UPDATE_PAGE);
  expect(store.get(viewingImageAtom)?.type).toBe("single");
});

test("ホイールと方向反転したキーでページ移動し、中ボタンでルーペを切り替える", async () => {
  const store = createStore();
  store.set(singleOrDoubleAtom, "single");
  await store.set(handleEventAtom, open);
  await store.set(handleEventAtom, { deltaY: 1 } as WheelEvent);
  expect(store.get(openingImageIndexAtom)).toBe(1);
  store.set(pageDirectionAtom, "right");
  await store.set(handleEventAtom, {
    key: "ArrowLeft",
    ctrlKey: false,
    shiftKey: false,
    metaKey: false,
  } as KeyboardEvent);
  expect(store.get(openingImageIndexAtom)).toBe(0);
  await store.set(handleEventAtom, { button: 1 } as MouseEvent);
  expect(store.get(isMagnifierEnabledAtom)).toBe(true);
});

test("ページ指定の範囲外は無視し、画像読み込み失敗はログに出す", async () => {
  const store = createStore();
  await store.set(handleEventAtom, open);
  for (const payload of [-1, 0.5, 3]) {
    await store.set(handleEventAtom, { event: AppEvent.MOVE_INDEX, payload });
  }
  expect(store.get(openingImageIndexAtom)).toBe(0);
  vi.mocked(getImageOrientation).mockRejectedValueOnce(new Error("decode"));
  await store.set(handleEventAtom, { event: AppEvent.MOVE_INDEX, payload: 2 });
  expect(store.get(logMessageAtom)).toBe("ページを表示できなかった: decode\n");
});

test("リネーム確定で入力欄を閉じ、失敗を画面に通知する", async () => {
  const store = createStore();
  await store.set(handleEventAtom, open);
  await store.set(handleEventAtom, AppEvent.OPEN_RENAME_VIEW);
  expect(store.get(isOpeningRenameViewAtom)).toBe(true);
  vi.mocked(createRenamedPathToExcludeExtensionName).mockResolvedValueOnce("/books/b.zip");
  vi.mocked(rename).mockRejectedValueOnce("denied");
  await store.set(handleEventAtom, { event: AppEvent.RENAME_SOURCE, payload: "b" });
  expect(createRenamedPathToExcludeExtensionName).toHaveBeenCalledWith(open.payload, "b");
  expect(store.get(isOpeningRenameViewAtom)).toBe(false);
  expect(store.get(logMessageAtom)).toBe("名前を変更できなかった: denied\n");
});

test("ファイルの判定失敗と解凍失敗をそれぞれ一度だけ表示する", async () => {
  const store = createStore();
  vi.mocked(getPathKind).mockRejectedValueOnce({ message: "stat" });
  await store.set(handleEventAtom, open);
  expect(store.get(logMessageAtom)).toBe("ファイルを開けなかった: stat\n");
  vi.mocked(extractArchiveImages).mockRejectedValueOnce(new Error("broken"));
  await store.set(handleEventAtom, open);
  expect(store.get(logMessageAtom)).toBe("broken\n");
});

test("検索とFinderの非同期エラーを一度ずつ表示する", async () => {
  const store = createStore();
  await store.set(handleEventAtom, open);
  vi.mocked(searchAtBrowser).mockRejectedValueOnce("offline");
  vi.mocked(revealItemInDir).mockRejectedValueOnce("denied");
  await store.set(handleEventAtom, AppEvent.SEARCH_FILE_NAME);
  await store.set(handleEventAtom, AppEvent.REVEAL_IN_FINDER);
  expect(store.get(logMessageAtom)).toBe(
    "ブラウザで検索できなかった: offline\nFinderで開けなかった: denied\n",
  );
});

test("振り分けボタンはリネーム中には無効で、移動失敗は専用表示だけに送る", async () => {
  const store = createStore();
  await store.set(handleEventAtom, open);
  vi.stubGlobal("window", { localStorage: { getItem: () => null, setItem: vi.fn() } });
  onTestFinished(() => {
    vi.unstubAllGlobals();
  });
  store.set(setArchiveSortRowsAtom, "/books", [{ destination: "/sorted" }]);
  const payload = store.get(currentArchiveSortRowsAtom)![0];
  const sort = { event: AppEvent.SORT_ARCHIVE, payload } as const;
  await store.set(handleEventAtom, AppEvent.OPEN_RENAME_VIEW);
  await store.set(handleEventAtom, sort);
  expect(moveArchive).not.toHaveBeenCalled();
  await store.set(handleEventAtom, AppEvent.CLOSE_RENAME_VIEW);
  vi.mocked(moveArchive).mockRejectedValueOnce("denied");
  await store.set(handleEventAtom, sort);
  expect(store.get(archiveSortErrorAtom)).toContain("denied");
  expect(store.get(logMessageAtom)).toBe("");
});
