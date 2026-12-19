import "./source/testSetup";
import { createStore } from "jotai";
import { moveArchive } from "../api/archive";
import { rename } from "../api/filesystem";
import { revealItemInDir } from "../api/opener";
import { AppViewMode } from "../types/app";
import { AppEvent } from "../types/event";
import { extractArchiveImages } from "../utils/archive";
import {
  createExclamationAddedPath,
  getPathKind,
  createRenamedPathToExcludeExtensionName,
} from "../utils/files";
import { getImageOrientation, searchAtBrowser } from "../utils/utils";
import {
  appViewMode,
  isOpeningRenameViewAtom,
  isMagnifierEnabledAtom,
  singleOrDoubleAtom,
  pageDirectionAtom,
} from "./app";
import { archiveSortErrorAtom, setArchiveSortRowsAtom } from "./archiveSorting";
import { keyboardConfigAtom } from "./config";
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
    preventDefault: vi.fn(),
    ctrlKey: false,
    shiftKey: false,
    metaKey: false,
  } as unknown as KeyboardEvent);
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

test("キーなしのボタンと割り当てたキーで同じ記号を追加し、従来のShift+1も維持する", async () => {
  const store = createStore();
  vi.stubGlobal("window", { localStorage: { getItem: () => null, setItem: vi.fn() } });
  onTestFinished(() => {
    vi.unstubAllGlobals();
  });
  await store.set(handleEventAtom, open);
  store.set(setArchiveSortRowsAtom, "/books", [
    { action: AppEvent.ADD_EXCLAMATION_MARK },
    { key: "f", action: AppEvent.ADD_EXCLAMATION_MARK },
  ]);
  const payload = store.get(currentArchiveSortRowsAtom)![0];
  const button = { event: AppEvent.SORT_ARCHIVE, payload } as const;
  vi.mocked(createExclamationAddedPath).mockImplementation(async (path) =>
    path.replace("/books/", "/books/!"),
  );
  await store.set(handleEventAtom, button);
  expect(rename).toHaveBeenLastCalledWith("/books/a.zip", "/books/!a.zip");
  const key = {
    key: "f",
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    preventDefault: vi.fn(),
  };
  await store.set(handleEventAtom, key as unknown as KeyboardEvent);
  expect(rename).toHaveBeenLastCalledWith("/books/!a.zip", "/books/!!a.zip");
  expect(searchAtBrowser).not.toHaveBeenCalled();
  await store.set(handleEventAtom, {
    ...key,
    key: "!",
    code: "Digit1",
    shiftKey: true,
  } as unknown as KeyboardEvent);
  expect(rename).toHaveBeenLastCalledWith("/books/!!a.zip", "/books/!!!a.zip");
  store.set(setArchiveSortRowsAtom, "/books", []);
  await store.set(handleEventAtom, button);
  expect(rename).toHaveBeenCalledTimes(3);
  expect(moveArchive).not.toHaveBeenCalled();
});

test("操作を割り当てたボタンでも検索の失敗を通知する", async () => {
  const store = createStore();
  vi.stubGlobal("window", { localStorage: { getItem: () => null, setItem: vi.fn() } });
  onTestFinished(() => {
    vi.unstubAllGlobals();
  });
  await store.set(handleEventAtom, open);
  store.set(setArchiveSortRowsAtom, "/books", [{ action: AppEvent.SEARCH_FILE_NAME }]);
  const payload = store.get(currentArchiveSortRowsAtom)![0];
  vi.mocked(searchAtBrowser).mockRejectedValueOnce("offline");
  await store.set(handleEventAtom, { event: AppEvent.SORT_ARCHIVE, payload });
  expect(store.get(logMessageAtom)).toBe("ブラウザで検索できなかった: offline\n");
});

test("変更したキーを復元し、同じ次ページ操作でもキーごとに反転する", async () => {
  const saved = new Map<string, string>();
  vi.stubGlobal("window", {
    localStorage: {
      getItem: (key: string) => saved.get(key) ?? null,
      setItem: (key: string, value: string) => saved.set(key, value),
    },
  });
  onTestFinished(() => {
    vi.unstubAllGlobals();
  });
  const settings = createStore();
  settings.set(
    keyboardConfigAtom,
    settings.get(keyboardConfigAtom).map((row) => {
      if (row.key === "ArrowLeft" && row.event === AppEvent.MOVE_NEXT_PAGE)
        return { ...row, key: "j", alt: true, isHorizontalSwitch: false };
      if (row.key === " " && !row.shift) return { ...row, isHorizontalSwitch: true };
      if (row.key === "f") return { ...row, key: "" };
      return row;
    }),
  );

  const store = createStore();
  store.set(singleOrDoubleAtom, "single");
  await store.set(handleEventAtom, open);
  const press = (key: string, altKey = false) =>
    store.set(handleEventAtom, {
      key,
      altKey,
      ctrlKey: false,
      shiftKey: false,
      metaKey: false,
      preventDefault: vi.fn(),
    } as unknown as KeyboardEvent);
  await press("ArrowLeft");
  await press("j");
  await press("f");
  expect(searchAtBrowser).not.toHaveBeenCalled();
  expect(store.get(openingImageIndexAtom)).toBe(0);
  await press(" ");
  expect(store.get(openingImageIndexAtom)).toBe(1);
  store.set(pageDirectionAtom, "right");
  await press("j", true);
  expect(store.get(openingImageIndexAtom)).toBe(2);
  await press(" ");
  expect(store.get(openingImageIndexAtom)).toBe(1);
});

test("ボタンにフォーカス中のEnterとSpaceはボタンの操作に使う", async () => {
  class Button {
    closest(selector: string) {
      return selector === "button" ? this : null;
    }
  }
  vi.stubGlobal("HTMLElement", Button);
  onTestFinished(() => {
    vi.unstubAllGlobals();
  });
  const store = createStore();
  await store.set(handleEventAtom, open);
  const preventDefault = vi.fn();
  for (const key of [" ", "Enter"]) {
    await store.set(handleEventAtom, {
      key,
      target: new Button(),
      preventDefault,
      ctrlKey: false,
      shiftKey: false,
      metaKey: false,
    } as unknown as KeyboardEvent);
  }
  expect(preventDefault).not.toHaveBeenCalled();
  expect(store.get(openingImageIndexAtom)).toBe(0);
  expect(store.get(isOpeningRenameViewAtom)).toBe(false);
});
