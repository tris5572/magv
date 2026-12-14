import { invoke } from "@tauri-apps/api/core";
import { exists, rename } from "@tauri-apps/plugin-fs";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { createStore } from "jotai";
import { AppViewMode } from "../types/app";
import type { ImageData } from "../types/data";
import { AppEvent } from "../types/event";
import { extractArchiveImages } from "../utils/archive";
import { readArchiveIdentity } from "../utils/archiveMove";
import {
  createExclamationAddedPath,
  createRenamedPathToExcludeExtensionName,
  dirFromPath,
  getFileList,
  getPathKind,
  parentDirPath,
} from "../utils/files";
import { getImageOrientation, searchAtBrowser } from "../utils/utils";
import {
  appModeAtom,
  appViewMode,
  canMoveNextAtom,
  canMovePrevAtom,
  cursorHideRequestAtom,
  isCursorVisibleAtom,
  isOpeningRenameViewAtom,
  isSlideshowRunningAtom,
  singleOrDoubleAtom,
  slideshowCountAtom,
  slideshowIntervalIdAtom,
  viewingImageAtom,
} from "./app";
import {
  DEFAULT_ARCHIVE_SORT_ROWS,
  archiveSortErrorAtom,
  setArchiveSortRowsAtom,
} from "./archiveSorting";
import { handleEventAtom } from "./event";
import { logMessageAtom } from "./log";
import {
  archiveSortHighlightAtom,
  archiveSortShortcutAtom,
  canRevealInFinderAtom,
  currentArchiveSortRowsAtom,
  handleAppEvent,
  imageListAtom,
  moveIndexAtom,
  openFileAtom,
  openingFolderPathAtom,
  openingImageIndexAtom,
  recentSourcePathListAtom,
  revealInFinderAtom,
} from "./source";

const nativeWindow = vi.hoisted(() => ({
  setTitle: vi.fn(async () => {}),
  setFocus: vi.fn(async () => {}),
}));
vi.mock("@tauri-apps/api/window", () => ({ getCurrentWindow: () => nativeWindow }));
vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("@tauri-apps/plugin-fs", () => ({ exists: vi.fn(async () => true), rename: vi.fn() }));
vi.mock("@tauri-apps/plugin-opener", () => ({ revealItemInDir: vi.fn() }));
vi.mock("../utils/archive", () => ({ extractArchiveImages: vi.fn() }));
vi.mock("../utils/archiveMove", () => ({ readArchiveIdentity: vi.fn() }));
vi.mock("../utils/files", () => ({
  createExclamationAddedPath: vi.fn(),
  createRenamedPathToExcludeExtensionName: vi.fn(),
  dirFromPath: vi.fn(),
  parentDirPath: vi.fn(),
  getFileList: vi.fn(),
  getPathKind: vi.fn(),
  getFileNameRemovedExtension: vi.fn(),
}));
vi.mock("../utils/utils", () => ({
  getImageOrientation: vi.fn(async () => "portrait"),
  searchAtBrowser: vi.fn(),
}));

function makeImages(
  names = ["vol1.zip/001.png", "vol1.zip/002.png", "vol2.rar/001.png"],
): ImageData[] {
  return names.map((name) => ({ name, source: new Blob([name]), orientation: undefined }));
}

beforeEach(() => {
  vi.mocked(getPathKind).mockResolvedValue("archive");
  vi.mocked(getFileList).mockImplementation(async (path) => [path]);
  vi.mocked(extractArchiveImages).mockImplementation(async () => makeImages());
  vi.mocked(readArchiveIdentity).mockImplementation(async (path) => `identity:${path}`);
});

afterEach(() => vi.resetAllMocks());

test("アーカイブの振り分け元に、閲覧中のフォルダのパスを取得する", async () => {
  const store = createStore();
  expect(store.get(openingFolderPathAtom)).toBeUndefined();
  await store.set(openFileAtom, "/books/series/a.zip");
  expect(store.get(openingFolderPathAtom)).toBe("/books/series");
  await store.set(openFileAtom, "/a.zip");
  expect(store.get(openingFolderPathAtom)).toBe("/");
});

describe("画像とフォルダの閲覧", () => {
  const first = "/books/first";
  const second = "/books/second";
  const selected = first + "/02.png";

  beforeEach(() => {
    vi.mocked(getPathKind).mockImplementation(async (path) =>
      path.endsWith(".png") ? "image" : "directory",
    );
    vi.mocked(dirFromPath).mockImplementation(async (path) => (path === selected ? first : path));
    vi.mocked(parentDirPath).mockResolvedValue("/books");
    vi.mocked(getFileList).mockImplementation(async (path, kind) => {
      if (kind === "directory" && path === "/books") return [first, second];
      if (kind !== "image") return [];
      if (path === first || path === selected) return [first + "/01.png", selected];
      if (path === second) return [second + "/01.png"];
      return [];
    });
  });

  test("画像を直接開き、隣のフォルダから戻ると指定した画像を復元する", async () => {
    const store = createStore();
    await store.set(openFileAtom, first);
    await store.set(openFileAtom, selected);
    expect(store.get(appModeAtom)).toBe("image");
    expect(store.get(openingFolderPathAtom)).toBe(first);
    expect(store.get(viewingImageAtom)).toEqual({ type: "single", source: selected });

    await store.set(handleAppEvent, AppEvent.SWITCH_NEXT_SOURCE);
    expect(store.get(openingFolderPathAtom)).toBe(second);
    expect(store.get(viewingImageAtom)).toEqual({ type: "single", source: second + "/01.png" });
    await store.set(handleAppEvent, AppEvent.SWITCH_PREV_SOURCE);
    expect(store.get(openingImageIndexAtom)).toBe(1);
    expect(store.get(recentSourcePathListAtom)).toEqual([first, second]);
    await store.set(revealInFinderAtom);
    expect(revealItemInDir).toHaveBeenCalledWith([selected]);
  });

  test.each(["空", "読み取り失敗"])("%s のフォルダでは表示と履歴を維持する", async (reason) => {
    const store = createStore();
    await store.set(openFileAtom, selected);
    if (reason === "読み取り失敗") {
      vi.mocked(getFileList).mockRejectedValueOnce(new Error("read failed"));
      await expect(store.set(openFileAtom, "/books/other")).rejects.toThrow("read failed");
    } else {
      await store.set(openFileAtom, "/books/other");
    }
    expect(store.get(openingFolderPathAtom)).toBe(first);
    expect(store.get(viewingImageAtom)).toEqual({ type: "single", source: selected });
    expect(store.get(recentSourcePathListAtom)).toEqual([first]);
    expect(nativeWindow.setTitle).toHaveBeenLastCalledWith("first");
  });
});

test("最近開いた履歴は重複を先頭に移し、最新の20件だけを残す", async () => {
  const store = createStore();
  const paths = Array.from({ length: 21 }, (_, i) => `/book-${i}.zip`);
  for (const path of paths) await store.set(openFileAtom, path);
  expect(store.get(recentSourcePathListAtom)).toEqual(paths.slice(1).reverse());

  await store.set(openFileAtom, "/book-10.zip");
  expect(store.get(recentSourcePathListAtom)).toEqual([
    "/book-10.zip",
    ...paths.slice(11).reverse(),
    ...paths.slice(1, 10).reverse(),
  ]);
});

test("ランダム移動は現在の書庫を除外し、削除済みの候補を引いたら選び直す", async () => {
  const store = createStore();
  vi.mocked(getFileList).mockResolvedValue(["/a.zip", "/deleted.zip", "/b.zip"]);
  await store.set(openFileAtom, "/a.zip");
  vi.mocked(exists).mockImplementation(async (path) => path !== "/deleted.zip");
  const random = vi.spyOn(Math, "random").mockReturnValueOnce(0).mockReturnValue(0.99);
  try {
    await store.set(handleAppEvent, AppEvent.SWITCH_RANDOM_SOURCE);
  } finally {
    random.mockRestore();
  }
  expect(exists).toHaveBeenNthCalledWith(1, "/deleted.zip");
  expect(store.get(recentSourcePathListAtom)).toEqual(["/b.zip", "/a.zip"]);
});

test("展開中に書庫が差し替わった場合は結果を破棄し、再度開くと展開し直す", async () => {
  const store = createStore();
  await store.set(openFileAtom, "/a.zip");
  vi.mocked(readArchiveIdentity).mockResolvedValueOnce("old").mockResolvedValue("new");
  await store.set(openFileAtom, "/b.zip");
  expect(store.get(logMessageAtom)).toContain("読み込み中にアーカイブが変更された");
  expect(store.get(recentSourcePathListAtom)).toEqual(["/a.zip"]);
  await store.set(revealInFinderAtom);
  expect(revealItemInDir).toHaveBeenCalledWith(["/a.zip"]);

  await store.set(openFileAtom, "/b.zip");
  expect(extractArchiveImages).toHaveBeenCalledTimes(3);
  expect(store.get(logMessageAtom)).toBe("");
  expect(store.get(recentSourcePathListAtom)).toEqual(["/b.zip", "/a.zip"]);
});

test.each(["single", "double"] as const)(
  "%s 表示で最終ページに到達すると自動送りと次への移動が無効になる",
  async (mode) => {
    const store = createStore();
    store.set(singleOrDoubleAtom, mode);
    vi.mocked(extractArchiveImages).mockResolvedValue(makeImages(["1", "2", "3", "4"]));
    await store.set(openFileAtom, `/slideshow-${mode}.zip`);
    expect(store.get(canMovePrevAtom)).toBe(false);
    expect(store.get(canMoveNextAtom)).toBe(true);

    vi.useFakeTimers();
    try {
      store.set(
        slideshowIntervalIdAtom,
        setInterval(() => {}, 100),
      );
      store.set(slideshowCountAtom, 500);
      await store.set(handleAppEvent, AppEvent.MOVE_NEXT_PAGE);
      expect(store.get(slideshowCountAtom)).toBe(0);
      if (mode === "single") {
        expect(store.get(isSlideshowRunningAtom)).toBe(true);
        await store.set(handleAppEvent, AppEvent.MOVE_NEXT_PAGE);
        expect(store.get(canMoveNextAtom)).toBe(true);
        await store.set(handleAppEvent, AppEvent.MOVE_NEXT_PAGE);
      }
      expect(store.get(openingImageIndexAtom)).toBe(mode === "single" ? 3 : 2);
      expect(store.get(viewingImageAtom)?.type).toBe(mode);
      expect(store.get(canMovePrevAtom)).toBe(true);
      expect(store.get(canMoveNextAtom)).toBe(false);
      expect(store.get(isSlideshowRunningAtom)).toBe(false);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  },
);

test("連結した全画像をページ送りし、外側のアーカイブ単位で閲覧位置を復元する", async () => {
  const store = createStore();
  store.set(singleOrDoubleAtom, "single");
  await store.set(openFileAtom, "/collection.zip");
  expect(store.get(imageListAtom)).toEqual([
    "vol1.zip/001.png",
    "vol1.zip/002.png",
    "vol2.rar/001.png",
  ]);
  await store.set(handleAppEvent, AppEvent.MOVE_NEXT_PAGE);
  await store.set(handleAppEvent, AppEvent.MOVE_NEXT_PAGE);
  expect(store.get(openingImageIndexAtom)).toBe(2);
  expect(store.get(viewingImageAtom)?.type).toBe("single");
  await store.set(openFileAtom, "/other.zip");
  await store.set(openFileAtom, "/collection.zip");
  expect(store.get(openingImageIndexAtom)).toBe(2);
  expect(store.get(recentSourcePathListAtom)).toEqual(["/collection.zip", "/other.zip"]);
  expect(nativeWindow.setTitle).toHaveBeenLastCalledWith("collection.zip");
});

test("見開きは連結後の画像列を使い、巻の境界でも通常どおり表示する", async () => {
  const store = createStore();
  await store.set(openFileAtom, "/collection.zip");
  await store.set(moveIndexAtom, { index: 1 });
  expect(store.get(viewingImageAtom)).toMatchObject({ type: "double" });
});

test("ページバーから直接移動してもカーソルを隠す", async () => {
  const store = createStore();
  await store.set(openFileAtom, "/page-bar.zip");
  store.set(isCursorVisibleAtom, true);

  await store.set(moveIndexAtom, { index: 1 });

  expect(store.get(openingImageIndexAtom)).toBe(1);
  expect(store.get(isCursorVisibleAtom)).toBe(false);
});

test("画像の準備中にカーソルが再表示されても、ページを表示するときに隠す", async () => {
  const store = createStore();
  store.set(singleOrDoubleAtom, "single");
  await store.set(openFileAtom, "/slow-page.zip");
  store.set(isCursorVisibleAtom, true);
  const orientation = Promise.withResolvers<"portrait">();
  vi.mocked(getImageOrientation).mockReturnValueOnce(orientation.promise);
  const visibleAtPageChange = vi.fn(() => store.get(isCursorVisibleAtom));
  const unsubscribe = store.sub(viewingImageAtom, visibleAtPageChange);

  const navigation = store.set(handleAppEvent, AppEvent.MOVE_NEXT_PAGE);
  expect(visibleAtPageChange).not.toHaveBeenCalled();
  store.set(isCursorVisibleAtom, true);
  orientation.resolve("portrait");
  await navigation;
  unsubscribe();

  expect(visibleAtPageChange).toHaveReturnedWith(false);
  expect(store.get(openingImageIndexAtom)).toBe(1);
});

test("設定の表示中はページ送りを受け付けず、処理中だったページ更新もカーソルを隠さない", async () => {
  const store = createStore();
  store.set(singleOrDoubleAtom, "single");
  await store.set(openFileAtom, "/settings-during-page-change.zip");
  const orientation = Promise.withResolvers<"portrait">();
  vi.mocked(getImageOrientation).mockReturnValueOnce(orientation.promise);
  const navigation = store.set(handleAppEvent, AppEvent.MOVE_NEXT_PAGE);
  store.set(appViewMode, AppViewMode.Setting);
  store.set(isCursorVisibleAtom, true);

  orientation.resolve("portrait");
  await navigation;
  await expect(store.set(handleEventAtom, AppEvent.MOVE_NEXT_PAGE)).resolves.toBeUndefined();

  expect(store.get(openingImageIndexAtom)).toBe(1);
  expect(store.get(isCursorVisibleAtom)).toBe(true);
});

test("ウィンドウのフォーカス応答を待たずにページを表示する", async () => {
  const store = createStore();
  const focusing = Promise.withResolvers<void>();
  nativeWindow.setFocus.mockReturnValueOnce(focusing.promise);
  const opening = store.set(openFileAtom, "/focus-pending.zip");

  try {
    await vi.waitFor(() => expect(store.get(viewingImageAtom)).toBeDefined());
  } finally {
    focusing.resolve();
    await opening;
  }
});

test("現在のページの表示設定を更新してもカーソルの表示を維持する", async () => {
  const store = createStore();
  await store.set(openFileAtom, "/display-mode.zip");
  store.set(isCursorVisibleAtom, true);
  store.set(singleOrDoubleAtom, "single");

  await store.set(handleAppEvent, AppEvent.UPDATE_PAGE);

  expect(store.get(viewingImageAtom)?.type).toBe("single");
  expect(store.get(isCursorVisibleAtom)).toBe(true);
});

test("上下の切替と先読みには外側のファイルパスを渡す", async () => {
  const store = createStore();
  vi.mocked(getFileList).mockResolvedValue(["/a.zip", "/b.zip", "/c.rar"]);
  await store.set(openFileAtom, "/b.zip");
  expect(extractArchiveImages).toHaveBeenCalledWith("/a.zip", { preload: true });
  expect(extractArchiveImages).toHaveBeenCalledWith("/c.rar", { preload: true });
  await store.set(handleAppEvent, AppEvent.SWITCH_NEXT_SOURCE);
  expect(nativeWindow.setTitle).toHaveBeenLastCalledWith("c.rar");
  await store.set(handleAppEvent, AppEvent.SWITCH_PREV_SOURCE);
  expect(nativeWindow.setTitle).toHaveBeenLastCalledWith("b.zip");
  expect(nativeWindow.setFocus).toHaveBeenCalledTimes(1); // 最初にファイルを開いたときだけ
});

test("カーソルが非表示のままでも、アーカイブ切替とその後のページ送りで非表示を要求する", async () => {
  const store = createStore();
  const paths = ["/cursor-first.zip", "/cursor-second.zip"];
  vi.mocked(getFileList).mockResolvedValue(paths);
  store.set(singleOrDoubleAtom, "single");
  await store.set(openFileAtom, paths[0]);

  for (const event of [AppEvent.SWITCH_NEXT_SOURCE, AppEvent.SWITCH_PREV_SOURCE]) {
    const beforeSwitch = store.get(cursorHideRequestAtom);
    const switching = store.set(handleAppEvent, event);
    const duringSwitch = store.get(cursorHideRequestAtom);
    expect(duringSwitch).not.toBe(beforeSwitch);
    await switching;
    expect(store.get(cursorHideRequestAtom)).not.toBe(duringSwitch);
    expect(store.get(isCursorVisibleAtom)).toBe(false);

    const beforePageTurn = store.get(cursorHideRequestAtom);
    const pageBefore = store.get(viewingImageAtom);
    const turningPage = store.set(handleAppEvent, AppEvent.MOVE_NEXT_PAGE);
    const duringPageTurn = store.get(cursorHideRequestAtom);
    expect(duringPageTurn).not.toBe(beforePageTurn);
    await turningPage;
    expect(store.get(viewingImageAtom)).not.toBe(pageBefore);
    expect(store.get(cursorHideRequestAtom)).not.toBe(duringPageTurn);
    expect(store.get(isCursorVisibleAtom)).toBe(false);
  }
});

test("先読み対象外だったファイルは、通常表示で読み直して結果を共有する", async () => {
  const store = createStore();
  vi.mocked(getFileList).mockResolvedValue(["/a.zip", "/b.zip"]);
  const preloading = Promise.withResolvers<ImageData[] | undefined>();
  vi.mocked(extractArchiveImages).mockImplementation(async (path, options) => {
    if (path === "/b.zip" && options?.preload) return preloading.promise;
    return makeImages();
  });
  await store.set(openFileAtom, "/a.zip");
  const first = store.set(openFileAtom, "/b.zip");
  const second = store.set(openFileAtom, "/b.zip");
  preloading.resolve(undefined);
  await Promise.all([first, second]);
  expect(
    vi
      .mocked(extractArchiveImages)
      .mock.calls.filter(([path, options]) => path === "/b.zip" && !options?.preload),
  ).toHaveLength(1);
  expect(store.get(imageListAtom)).toHaveLength(3);
});

test("先読みが失敗しても、通常表示では再試行する", async () => {
  const store = createStore();
  vi.mocked(getFileList).mockResolvedValue(["/a.zip", "/b.zip"]);
  const preloading = Promise.withResolvers<ImageData[] | undefined>();
  vi.mocked(extractArchiveImages).mockImplementation(async (path, options) => {
    if (path === "/b.zip" && options?.preload) return preloading.promise;
    return makeImages();
  });
  await store.set(openFileAtom, "/a.zip");
  const opening = store.set(openFileAtom, "/b.zip");
  preloading.reject(new Error("preload failed"));
  await opening;
  expect(nativeWindow.setTitle).toHaveBeenLastCalledWith("b.zip");
  expect(store.get(logMessageAtom)).toBe("");
});

test("展開失敗時には前の表示を保持し、エラーを表示する", async () => {
  const store = createStore();
  await store.set(openFileAtom, "/good.zip");
  const previous = store.get(viewingImageAtom);
  vi.mocked(extractArchiveImages).mockRejectedValue(new Error("broken.zip/vol2.rar: 展開失敗"));
  await store.set(openFileAtom, "/broken.zip");
  expect(store.get(viewingImageAtom)).toBe(previous);
  expect(store.get(recentSourcePathListAtom)).toEqual(["/good.zip"]);
  expect(store.get(logMessageAtom)).toContain("broken.zip/vol2.rar");
});

test("キャッシュはストア間で共有しない", async () => {
  await createStore().set(openFileAtom, "/book.zip");
  await createStore().set(openFileAtom, "/book.zip");
  expect(extractArchiveImages).toHaveBeenCalledTimes(2);
});

test("Finder では表示中の単体画像または見開きの2枚を選択する", async () => {
  const store = createStore();
  expect(store.get(canRevealInFinderAtom)).toBe(false);
  await store.set(revealInFinderAtom);
  expect(revealItemInDir).not.toHaveBeenCalled();

  store.set(viewingImageAtom, { type: "single", source: "/book/001.png" });
  expect(store.get(canRevealInFinderAtom)).toBe(true);
  await store.set(revealInFinderAtom);
  expect(revealItemInDir).toHaveBeenLastCalledWith(["/book/001.png"]);

  store.set(viewingImageAtom, {
    type: "double",
    source1: "/book/002.png",
    source2: "/book/003.png",
  });
  await store.set(revealInFinderAtom);
  expect(revealItemInDir).toHaveBeenLastCalledWith(["/book/002.png", "/book/003.png"]);
});

test("アーカイブ切り替え中も、画面に表示中のページの元ファイルを選択する", async () => {
  const store = createStore();
  store.set(singleOrDoubleAtom, "single");
  await store.set(openFileAtom, "/book/a.zip");
  await store.set(revealInFinderAtom);
  expect(revealItemInDir).toHaveBeenLastCalledWith(["/book/a.zip"]);

  const orientation = Promise.withResolvers<"portrait">();
  vi.mocked(getImageOrientation).mockReturnValueOnce(orientation.promise);
  const opening = store.set(openFileAtom, "/book/b.rar");
  try {
    await vi.waitFor(() => expect(nativeWindow.setTitle).toHaveBeenLastCalledWith("b.rar"));
    expect(store.get(canRevealInFinderAtom)).toBe(true);
    await store.set(revealInFinderAtom);
    expect(revealItemInDir).toHaveBeenLastCalledWith(["/book/a.zip"]);
  } finally {
    orientation.resolve("portrait");
    await opening;
  }

  expect(store.get(canRevealInFinderAtom)).toBe(true);
  await store.set(revealInFinderAtom);
  expect(revealItemInDir).toHaveBeenLastCalledWith(["/book/b.rar"]);
});

test("切り替え前のページ読み込みが遅れても、表示や Finder の対象が元に戻らない", async () => {
  const store = createStore();
  store.set(singleOrDoubleAtom, "single");
  await store.set(openFileAtom, "/book/a.zip");

  const orientation = Promise.withResolvers<"portrait">();
  vi.mocked(getImageOrientation).mockReturnValueOnce(orientation.promise);
  const turning = store.set(moveIndexAtom, { index: 1 });
  await store.set(openFileAtom, "/book/b.rar");
  const current = store.get(viewingImageAtom);
  orientation.resolve("portrait");
  await turning;

  expect(store.get(viewingImageAtom)).toBe(current);
  await store.set(revealInFinderAtom);
  expect(revealItemInDir).toHaveBeenLastCalledWith(["/book/b.rar"]);
});

test("リネーム後も新しいパスで閲覧位置と展開済み画像を再利用する", async () => {
  const store = createStore();
  vi.mocked(readArchiveIdentity).mockImplementation(async (path) =>
    path === "/rename-history/other.zip" ? "other" : "book",
  );
  vi.mocked(createRenamedPathToExcludeExtensionName).mockResolvedValue("/rename-history/new.zip");
  await store.set(openFileAtom, "/rename-history/old.zip");
  await store.set(moveIndexAtom, { index: 2 });
  await store.set(handleAppEvent, { event: AppEvent.RENAME_SOURCE, payload: "new" });
  expect(store.get(recentSourcePathListAtom)).toEqual(["/rename-history/new.zip"]);
  await store.set(openFileAtom, "/rename-history/other.zip");
  await store.set(openFileAtom, "/rename-history/new.zip");
  expect(store.get(openingImageIndexAtom)).toBe(2);
  expect(store.get(recentSourcePathListAtom)).toEqual([
    "/rename-history/new.zip",
    "/rename-history/other.zip",
  ]);
  expect(extractArchiveImages).toHaveBeenCalledTimes(2);
});

test("名前入力と先頭への記号付与のどちらでも、リネーム後の書庫を選択する", async () => {
  const store = createStore();
  vi.mocked(createRenamedPathToExcludeExtensionName).mockResolvedValue("/new.zip");
  vi.mocked(createExclamationAddedPath).mockResolvedValue("/!new.zip");
  await store.set(openFileAtom, "/old.zip");

  await store.set(handleAppEvent, { event: AppEvent.RENAME_SOURCE, payload: "new" });
  expect(rename).toHaveBeenLastCalledWith("/old.zip", "/new.zip");
  await store.set(revealInFinderAtom);
  expect(revealItemInDir).toHaveBeenLastCalledWith(["/new.zip"]);

  await store.set(handleAppEvent, AppEvent.ADD_EXCLAMATION_MARK);
  expect(rename).toHaveBeenLastCalledWith("/new.zip", "/!new.zip");
  await store.set(revealInFinderAtom);
  expect(revealItemInDir).toHaveBeenLastCalledWith(["/!new.zip"]);
});

test.each([
  ["/b.rar", "/b.rar"],
  ["/a.zip", "/!a.zip"],
])("リネーム中に %s を開くと Finder では %s を選択する", async (openedPath, expectedPath) => {
  const store = createStore();
  const renaming = Promise.withResolvers<void>();
  vi.mocked(createExclamationAddedPath).mockResolvedValue("/!a.zip");
  vi.mocked(rename).mockReturnValueOnce(renaming.promise);
  await store.set(openFileAtom, "/a.zip");
  const pending = store.set(handleAppEvent, AppEvent.ADD_EXCLAMATION_MARK);
  try {
    await vi.waitFor(() => expect(rename).toHaveBeenCalledWith("/a.zip", "/!a.zip"));
    await store.set(openFileAtom, openedPath);
  } finally {
    renaming.resolve();
    await pending;
  }
  expect(nativeWindow.setTitle).toHaveBeenLastCalledWith(expectedPath.slice(1));
  await store.set(revealInFinderAtom);
  expect(revealItemInDir).toHaveBeenLastCalledWith([expectedPath]);
});

test("Finder で開けなかった理由をログに表示する", async () => {
  const store = createStore();
  await store.set(openFileAtom, "/book.zip");
  vi.mocked(revealItemInDir).mockRejectedValueOnce("ファイルが見つからない");
  await store.set(revealInFinderAtom);
  expect(store.get(logMessageAtom)).toBe("Finderで開けなかった: ファイルが見つからない\n");
});

describe("アーカイブの振り分け", () => {
  const first = "/inbox/1.zip";
  const second = "/inbox/2.zip";
  const third = "/inbox/3.zip";
  const moved = "/sorted/2_.zip";
  const inboxRows = [{ key: "1", destination: "/sorted" }, ...DEFAULT_ARCHIVE_SORT_ROWS.slice(1)];

  beforeEach(() => {
    vi.stubGlobal("window", {
      localStorage: { getItem: () => null, setItem: () => {} },
    });
    vi.mocked(getFileList).mockResolvedValue([first, second, third]);
  });
  afterEach(() => vi.unstubAllGlobals());

  test("一覧の割り当ては閲覧元フォルダと設定の変更に追従する", async () => {
    const store = createStore();
    const otherRows = [{ key: "1", destination: "/other" }, ...DEFAULT_ARCHIVE_SORT_ROWS.slice(1)];
    store.set(setArchiveSortRowsAtom, "/inbox", inboxRows);
    store.set(setArchiveSortRowsAtom, "/unrelated", otherRows);
    expect(store.get(currentArchiveSortRowsAtom)).toBeUndefined();

    await store.set(openFileAtom, first);
    expect(store.get(currentArchiveSortRowsAtom)).toEqual(inboxRows);
    const reordered = [{ key: "a", destination: "/last" }, ...inboxRows.slice(0, -1)];
    store.set(setArchiveSortRowsAtom, "/inbox", reordered);
    expect(store.get(currentArchiveSortRowsAtom)).toEqual(reordered);

    const orientation = Promise.withResolvers<"portrait">();
    vi.mocked(getImageOrientation).mockReturnValueOnce(orientation.promise);
    const opening = store.set(openFileAtom, "/unrelated/list.zip");
    try {
      await vi.waitFor(() => expect(nativeWindow.setTitle).toHaveBeenLastCalledWith("list.zip"));
      expect(store.get(currentArchiveSortRowsAtom)).toEqual(reordered);
    } finally {
      orientation.resolve("portrait");
      await opening;
    }
    expect(store.get(currentArchiveSortRowsAtom)).toEqual(otherRows);
    await store.set(openFileAtom, "/unassigned/list.zip");
    expect(store.get(currentArchiveSortRowsAtom)).toEqual(DEFAULT_ARCHIVE_SORT_ROWS);
  });

  test("キーなしの同じ移動先を一覧で選ぶと、その欄だけを強調し次を開く", async () => {
    const store = createStore();
    store.set(setArchiveSortRowsAtom, "/inbox", [
      { destination: "/sorted" },
      { destination: "/sorted" },
    ]);
    await store.set(openFileAtom, second);
    const row = store.get(currentArchiveSortRowsAtom)![1]!;
    vi.mocked(invoke).mockResolvedValueOnce([moved, "id"]);
    await store.set(archiveSortShortcutAtom, row);
    expect(invoke).toHaveBeenLastCalledWith(
      "move_archive",
      expect.objectContaining({
        source: second,
        destination: "/sorted/2.zip",
      }),
    );
    expect(store.get(archiveSortHighlightAtom)?.row).toBe(row);
    expect(nativeWindow.setTitle).toHaveBeenLastCalledWith("3.zip");
  });

  test("振り分け後に次のアーカイブを表示し、取り消すと元のページを開いて最新の一覧で前後移動する", async () => {
    const store = createStore();
    store.set(singleOrDoubleAtom, "single");
    store.set(setArchiveSortRowsAtom, "/inbox", inboxRows);
    store.set(setArchiveSortRowsAtom, "/sorted", [
      { key: "1", destination: "/another-folder" },
      ...DEFAULT_ARCHIVE_SORT_ROWS.slice(1),
    ]);
    vi.mocked(invoke).mockResolvedValueOnce([moved, "id"]);
    await store.set(openFileAtom, second);
    await store.set(handleAppEvent, AppEvent.MOVE_NEXT_PAGE);
    const page = store.get(viewingImageAtom);

    await store.set(archiveSortShortcutAtom, "1");

    expect(invoke).toHaveBeenLastCalledWith("move_archive", {
      source: second,
      destination: "/sorted/2.zip",
      addSuffix: true,
      expectedIdentity: `identity:${second}`,
    });
    expect(nativeWindow.setTitle).toHaveBeenLastCalledWith("3.zip");
    expect(store.get(viewingImageAtom)).not.toBe(page);
    expect(store.get(openingImageIndexAtom)).toBe(0);
    expect(store.get(openingFolderPathAtom)).toBe("/inbox");
    expect(store.get(currentArchiveSortRowsAtom)).toEqual(inboxRows);
    expect(store.get(archiveSortHighlightAtom)?.row.key).toBe("1");
    expect(store.get(logMessageAtom)).toBe("");
    expect(store.get(archiveSortErrorAtom)).toBeUndefined();
    expect(store.get(recentSourcePathListAtom)).toEqual([third, moved]);

    vi.mocked(getFileList).mockResolvedValue([first, third]);
    await store.set(handleAppEvent, AppEvent.SWITCH_PREV_SOURCE);
    expect(nativeWindow.setTitle).toHaveBeenLastCalledWith("1.zip");
    await store.set(handleAppEvent, AppEvent.SWITCH_NEXT_SOURCE);
    expect(nativeWindow.setTitle).toHaveBeenLastCalledWith("3.zip");
    expect(getFileList).toHaveBeenCalledTimes(1);

    vi.mocked(getFileList).mockResolvedValue(["/inbox/1a.zip", second, "/inbox/2a.zip"]);

    vi.mocked(invoke).mockResolvedValueOnce([second, "id"]);
    await store.set(archiveSortShortcutAtom, "0");
    expect(store.get(archiveSortHighlightAtom)).toBeUndefined();
    expect(store.get(logMessageAtom)).toBe("");
    expect(store.get(archiveSortErrorAtom)).toBeUndefined();
    expect(invoke).toHaveBeenLastCalledWith("move_archive", {
      source: moved,
      destination: second,
      addSuffix: false,
      expectedIdentity: "id",
    });
    expect(getFileList).toHaveBeenLastCalledWith(second, "archive");
    expect(nativeWindow.setTitle).toHaveBeenLastCalledWith("2.zip");
    expect(store.get(openingImageIndexAtom)).toBe(1);
    await store.set(archiveSortShortcutAtom, "0");
    expect(invoke).toHaveBeenCalledTimes(2);
    expect(getFileList).toHaveBeenCalledTimes(2);

    await store.set(handleAppEvent, AppEvent.SWITCH_PREV_SOURCE);
    expect(nativeWindow.setTitle).toHaveBeenLastCalledWith("1a.zip");
    await store.set(handleAppEvent, AppEvent.SWITCH_NEXT_SOURCE);
    expect(nativeWindow.setTitle).toHaveBeenLastCalledWith("2.zip");
    await store.set(handleAppEvent, AppEvent.SWITCH_NEXT_SOURCE);
    expect(nativeWindow.setTitle).toHaveBeenLastCalledWith("2a.zip");
  });

  test("取り消し後に一覧を取得できない場合は開く処理の失敗を通知し、再移動しない", async () => {
    const store = createStore();
    store.set(setArchiveSortRowsAtom, "/inbox", inboxRows);
    vi.mocked(invoke).mockResolvedValueOnce([moved, "id"]).mockResolvedValueOnce([second, "id"]);
    await store.set(openFileAtom, second);
    await store.set(archiveSortShortcutAtom, "1");

    vi.mocked(getFileList).mockRejectedValueOnce(new Error("一覧取得失敗"));
    await store.set(archiveSortShortcutAtom, "0");
    expect(store.get(archiveSortErrorAtom)).toBe(
      "元に戻したアーカイブを開けなかった。\n一覧取得失敗",
    );
    await store.set(archiveSortShortcutAtom, "0");
    expect(invoke).toHaveBeenCalledTimes(2);
  });

  test("同じキーでの連続した移動でも、最後の移動から3秒間強調し直す", async () => {
    const store = createStore();
    store.set(setArchiveSortRowsAtom, "/inbox", inboxRows);
    await store.set(openFileAtom, first);

    vi.useFakeTimers();
    try {
      const moving = Promise.withResolvers<[string, string]>();
      const loadingNextPage = Promise.withResolvers<void>();
      const nextOrientation = Promise.withResolvers<"portrait">();
      vi.mocked(invoke).mockReturnValueOnce(moving.promise);
      vi.mocked(getImageOrientation).mockImplementationOnce(() => {
        loadingNextPage.resolve();
        return nextOrientation.promise;
      });
      const pending = store.set(archiveSortShortcutAtom, "1");
      expect(store.get(archiveSortHighlightAtom)).toBeUndefined();
      moving.resolve(["/sorted/1.zip", "first-id"]);
      try {
        await loadingNextPage.promise;
        expect(store.get(archiveSortHighlightAtom)).toEqual({
          row: inboxRows[0],
          id: 1,
          expiresAt: 3_000,
        });
      } finally {
        nextOrientation.resolve("portrait");
        await pending;
      }

      vi.advanceTimersByTime(2_900);
      vi.mocked(invoke).mockResolvedValueOnce(["/sorted/2.zip", "second-id"]);
      await store.set(archiveSortShortcutAtom, "1");
      expect(store.get(archiveSortHighlightAtom)).toEqual({
        row: inboxRows[0],
        id: 2,
        expiresAt: 5_900,
      });

      vi.advanceTimersByTime(2_999);
      expect(store.get(archiveSortHighlightAtom)).toEqual({
        row: inboxRows[0],
        id: 2,
        expiresAt: 5_900,
      });
      vi.advanceTimersByTime(1);
      expect(store.get(archiveSortHighlightAtom)).toBeUndefined();

      vi.mocked(invoke).mockResolvedValueOnce(["/sorted/3.zip", "third-id"]);
      await store.set(archiveSortShortcutAtom, "1");
      expect(store.get(archiveSortHighlightAtom)).toEqual({
        row: inboxRows[0],
        id: 3,
        expiresAt: 8_900,
      });
    } finally {
      vi.useRealTimers();
    }
  });

  test("C の振り分け後は D を開き、上下どちらからも B と D の間で C を飛ばす", async () => {
    const store = createStore();
    store.set(setArchiveSortRowsAtom, "/inbox", inboxRows);
    vi.mocked(getFileList).mockResolvedValue(
      ["A", "B", "C", "D", "E"].map((name) => `/inbox/${name}.zip`),
    );
    vi.mocked(invoke).mockResolvedValueOnce(["/sorted/C.zip", "id"]);
    await store.set(openFileAtom, "/inbox/C.zip");
    await store.set(archiveSortShortcutAtom, "1");
    expect(nativeWindow.setTitle).toHaveBeenLastCalledWith("D.zip");

    const up = AppEvent.SWITCH_PREV_SOURCE;
    const down = AppEvent.SWITCH_NEXT_SOURCE;
    for (const [event, name] of [
      [up, "B"],
      [down, "D"],
      [down, "E"],
      [up, "D"],
      [up, "B"],
    ] as const) {
      await store.set(handleAppEvent, event);
      expect(nativeWindow.setTitle).toHaveBeenLastCalledWith(`${name}.zip`);
    }
  });

  test("連続で振り分ける際は移動済みの項目を飛ばし、末尾では現在のページを保持する", async () => {
    const store = createStore();
    store.set(setArchiveSortRowsAtom, "/inbox", inboxRows);
    vi.mocked(invoke)
      .mockResolvedValueOnce([moved, "second-id"])
      .mockResolvedValueOnce(["/sorted/1.zip", "first-id"])
      .mockResolvedValueOnce(["/sorted/3.zip", "third-id"]);

    await store.set(openFileAtom, second);
    await store.set(archiveSortShortcutAtom, "1");
    await store.set(handleAppEvent, AppEvent.SWITCH_PREV_SOURCE);
    expect(nativeWindow.setTitle).toHaveBeenLastCalledWith("1.zip");

    await store.set(archiveSortShortcutAtom, "1");
    expect(nativeWindow.setTitle).toHaveBeenLastCalledWith("3.zip");
    const lastPage = store.get(viewingImageAtom);
    await store.set(archiveSortShortcutAtom, "1");

    expect(vi.mocked(invoke).mock.calls).toEqual([
      ["move_archive", expect.objectContaining({ source: second })],
      ["move_archive", expect.objectContaining({ source: first })],
      ["move_archive", expect.objectContaining({ source: third })],
    ]);
    expect(store.get(viewingImageAtom)).toBe(lastPage);
    await store.set(revealInFinderAtom);
    expect(revealItemInDir).toHaveBeenLastCalledWith(["/sorted/3.zip"]);
    expect(store.get(logMessageAtom)).toBe("");
    expect(store.get(archiveSortErrorAtom)).toBeUndefined();
  });

  test("次のアーカイブを開けない場合はエラーを通知し、移動は取り消せる", async () => {
    const store = createStore();
    store.set(setArchiveSortRowsAtom, "/inbox", inboxRows);
    vi.mocked(extractArchiveImages).mockImplementation(async (path) => {
      if (path === third) throw new Error("破損したアーカイブ");
      return makeImages();
    });
    vi.mocked(invoke).mockResolvedValueOnce([moved, "id"]).mockResolvedValueOnce([second, "id"]);
    await store.set(openFileAtom, second);
    const page = store.get(viewingImageAtom);

    await store.set(archiveSortShortcutAtom, "1");

    expect(store.get(viewingImageAtom)).toBe(page);
    expect(store.get(logMessageAtom)).toBe("");
    expect(store.get(archiveSortErrorAtom)).toBe(
      "次のアーカイブを開けなかった。\n破損したアーカイブ",
    );
    await store.set(archiveSortShortcutAtom, "0");
    expect(nativeWindow.setTitle).toHaveBeenLastCalledWith("2.zip");
  });

  test("リネーム中の振り分けを抑止し、失敗後は元のパスで移動を要求する", async () => {
    const store = createStore();
    store.set(setArchiveSortRowsAtom, "/inbox", inboxRows);
    await store.set(openFileAtom, second);
    const renaming = Promise.withResolvers<void>();
    vi.mocked(createExclamationAddedPath).mockResolvedValue("/inbox/!2.zip");
    vi.mocked(rename).mockReturnValueOnce(renaming.promise);
    const pending = store.set(handleAppEvent, AppEvent.ADD_EXCLAMATION_MARK);
    try {
      await vi.waitFor(() => expect(rename).toHaveBeenCalledWith(second, "/inbox/!2.zip"));
      await store.set(archiveSortShortcutAtom, "1");
      expect(invoke).not.toHaveBeenCalled();
    } finally {
      renaming.reject(new Error("rename failed"));
      await expect(pending).rejects.toThrow("rename failed");
    }
    vi.mocked(invoke).mockRejectedValueOnce("移動先がない");
    await store.set(archiveSortShortcutAtom, "1");
    expect(invoke).toHaveBeenCalledWith(
      "move_archive",
      expect.objectContaining({
        source: second,
        expectedIdentity: `identity:${second}`,
      }),
    );
  });

  test("移動中の入力は二重実行せず、取消に失敗した場合は再試行できる", async () => {
    const store = createStore();
    const source = "/inbox/busy.zip";
    const destination = "/sorted/busy.zip";
    const moving = Promise.withResolvers<[string, string]>();
    store.set(setArchiveSortRowsAtom, "/inbox", inboxRows);
    vi.mocked(invoke).mockReturnValueOnce(moving.promise);
    await store.set(openFileAtom, source);
    const pending = store.set(archiveSortShortcutAtom, "1");
    try {
      await store.set(archiveSortShortcutAtom, "1");
      await store.set(openFileAtom, third);
      expect(invoke).toHaveBeenCalledTimes(1);
      expect(nativeWindow.setTitle).toHaveBeenLastCalledWith("busy.zip");
    } finally {
      moving.resolve([destination, "id"]);
      await pending;
    }

    vi.mocked(invoke).mockRejectedValueOnce("復元先に同名の項目がある");
    await store.set(archiveSortShortcutAtom, "0");
    expect(store.get(logMessageAtom)).toBe("");
    expect(store.get(archiveSortErrorAtom)).toBe(
      "移動を取り消せなかった。\n復元先に同名の項目がある",
    );
    await store.set(revealInFinderAtom);
    expect(revealItemInDir).toHaveBeenLastCalledWith([destination]);

    vi.mocked(invoke).mockResolvedValueOnce([source, "id"]);
    await store.set(archiveSortShortcutAtom, "0");
    expect(store.get(archiveSortErrorAtom)).toBeUndefined();
    await store.set(revealInFinderAtom);
    expect(revealItemInDir).toHaveBeenLastCalledWith([source]);
    expect(invoke).toHaveBeenCalledTimes(3);
  });

  test("同じパスのアーカイブが入れ替わった場合も、最後に表示した内容の識別子で移動を要求する", async () => {
    const store = createStore();
    const path = "/inbox/replaced.zip";
    store.set(setArchiveSortRowsAtom, "/inbox", inboxRows);
    await store.set(openFileAtom, path);
    vi.mocked(readArchiveIdentity).mockResolvedValue("new identity");
    vi.mocked(invoke).mockRejectedValueOnce("閲覧時から移動元のファイルが変更されている");

    await store.set(archiveSortShortcutAtom, "1");
    expect(invoke).toHaveBeenLastCalledWith(
      "move_archive",
      expect.objectContaining({ source: path, expectedIdentity: `identity:${path}` }),
    );
    expect(store.get(logMessageAtom)).toBe("");
    expect(store.get(archiveSortErrorAtom)).toBe(
      "移動できなかった。\n閲覧時から移動元のファイルが変更されている",
    );
    expect(store.get(archiveSortHighlightAtom)).toBeUndefined();

    await store.set(openFileAtom, path);
    expect(extractArchiveImages).toHaveBeenCalledTimes(2);
  });

  test.each<{ assignedKey: string; keys: KeyboardEventInit }>([
    { assignedKey: "9", keys: { key: "9" } },
    { assignedKey: "f", keys: { key: "F" } },
    { assignedKey: "shift+1", keys: { key: "!", code: "Digit1", shiftKey: true } },
    { assignedKey: "alt+0", keys: { key: "º", code: "Digit0", altKey: true } },
    { assignedKey: "alt+e", keys: { key: "Dead", code: "KeyE", altKey: true } },
    {
      assignedKey: "ctrl+shift+meta+k",
      keys: {
        key: "K",
        code: "KeyK",
        ctrlKey: true,
        shiftKey: true,
        metaKey: true,
      },
    },
  ])(
    "振り分けキー $assignedKey は割り当てと完全に一致した場合だけ実行する",
    async ({ assignedKey, keys }) => {
      vi.stubGlobal(
        "KeyboardEvent",
        class extends Event {
          constructor(type: string, init: KeyboardEventInit) {
            super(type, init);
            Object.assign(this, { ctrlKey: false, metaKey: false, shiftKey: false }, init);
          }
        },
      );
      class EditableElement {
        isContentEditable = true;
      }
      vi.stubGlobal("HTMLElement", EditableElement);
      const store = createStore();
      const input = new KeyboardEvent("keydown", keys);
      Object.defineProperty(input, "target", { value: new EditableElement() });
      const press = (event: KeyboardEvent) =>
        expect(store.set(handleEventAtom, event)).resolves.toBeUndefined();
      const key = new KeyboardEvent("keydown", keys);
      await store.set(openFileAtom, second);
      if (assignedKey === "f") {
        await press(new KeyboardEvent("keydown", { key: "f" }));
        expect(searchAtBrowser).toHaveBeenCalledTimes(1);
        vi.mocked(searchAtBrowser).mockClear();
      }
      store.set(setArchiveSortRowsAtom, "/inbox", [
        ...DEFAULT_ARCHIVE_SORT_ROWS.slice(0, -1),
        { key: assignedKey, destination: "/sorted" },
      ]);

      await press(input);
      await press(new KeyboardEvent("keydown", { ...keys, repeat: true }));
      await press(new KeyboardEvent("keydown", { ...keys, ctrlKey: !keys.ctrlKey }));
      await press(new KeyboardEvent("keydown", { ...keys, isComposing: true }));
      store.set(appViewMode, AppViewMode.Setting);
      await press(key);
      store.set(appViewMode, AppViewMode.Image);
      store.set(isOpeningRenameViewAtom, true);
      await press(key);
      expect(invoke).not.toHaveBeenCalled();

      store.set(isOpeningRenameViewAtom, false);
      vi.mocked(invoke).mockResolvedValueOnce([moved, "id"]);
      await press(key);
      expect(invoke).toHaveBeenCalledExactlyOnceWith("move_archive", {
        source: second,
        destination: "/sorted/2.zip",
        addSuffix: true,
        expectedIdentity: `identity:${second}`,
      });
      expect(searchAtBrowser).not.toHaveBeenCalled();
      expect(nativeWindow.setTitle).toHaveBeenLastCalledWith("3.zip");
    },
  );
});
