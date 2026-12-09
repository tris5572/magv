import { rename } from "@tauri-apps/plugin-fs";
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
  getFileList,
  getPathKind,
} from "../utils/files";
import { getImageOrientation } from "../utils/utils";
import {
  appViewMode,
  cursorHideRequestAtom,
  isCursorVisibleAtom,
  singleOrDoubleAtom,
  viewingImageAtom,
} from "./app";
import { handleEventAtom } from "./event";
import { logMessageAtom } from "./log";
import {
  canRevealInFinderAtom,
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
vi.mock("@tauri-apps/plugin-fs", () => ({ exists: vi.fn(async () => true), rename: vi.fn() }));
vi.mock("@tauri-apps/plugin-opener", () => ({ revealItemInDir: vi.fn() }));
vi.mock("../utils/archive", () => ({ extractArchiveImages: vi.fn() }));
vi.mock("../utils/archiveMove", () => ({ readArchiveIdentity: vi.fn() }));
vi.mock("../utils/files", () => ({
  createExclamationAddedPath: vi.fn(),
  createRenamedPathToExcludeExtensionName: vi.fn(),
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
])(
  "リネーム中に %s を開くと Finder では %s を選択する",
  async (openedPath, expectedPath) => {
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
  },
);

test("Finder で開けなかった理由をログに表示する", async () => {
  const store = createStore();
  await store.set(openFileAtom, "/book.zip");
  vi.mocked(revealItemInDir).mockRejectedValueOnce("ファイルが見つからない");
  await store.set(revealInFinderAtom);
  expect(store.get(logMessageAtom)).toBe("Finderで開けなかった: ファイルが見つからない\n");
});
