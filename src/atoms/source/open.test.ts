import { nativeWindow } from "./testSetup";
import { rename } from "../../api/filesystem";
import { getImageOrientation } from "../../utils/utils";
import { revealItemInDir } from "../../api/opener";
import { createStore } from "jotai";
import { AppEvent } from "../../types/event";
import { extractArchiveImages } from "../../utils/archive";
import { dirFromPath, getFileList, getPathKind, parentDirPath } from "../../utils/files";
import { logMessageAtom } from "../log";
import {
  appModeAtom,
  imageListAtom,
  currentArchiveSortRowsAtom,
  viewingImageAtom,
  handleAppEvent,
  openFileAtom,
  openingFolderPathAtom,
  openingImageIndexAtom,
  recentSourcePathListAtom,
  revealInFinderAtom,
} from "../source";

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

  test("画像の親フォルダを取得できなければ、開いていた書庫の状態を維持する", async () => {
    const store = createStore();
    vi.mocked(getPathKind).mockResolvedValueOnce("archive");
    await store.set(openFileAtom, "/inbox/book.zip");
    const images = store.get(imageListAtom);
    const page = store.get(viewingImageAtom);

    vi.mocked(dirFromPath).mockRejectedValueOnce(new Error("stat failed"));
    await expect(store.set(openFileAtom, selected)).rejects.toThrow("stat failed");
    expect(store.get(appModeAtom)).toBe("archive");
    expect(store.get(openingFolderPathAtom)).toBe("/inbox");
    expect(store.get(imageListAtom)).toEqual(images);
    expect(store.get(viewingImageAtom)).toBe(page);
    expect(store.get(recentSourcePathListAtom)).toEqual(["/inbox/book.zip"]);
    await store.set(revealInFinderAtom);
    expect(revealItemInDir).toHaveBeenLastCalledWith(["/inbox/book.zip"]);
  });

  test("書庫とフォルダを切り替えると移動先と Finder の対象も切り替わる", async () => {
    const store = createStore();
    await store.set(openFileAtom, first);
    vi.mocked(getPathKind).mockResolvedValueOnce("archive");
    vi.mocked(getFileList).mockResolvedValueOnce(["/inbox/book.zip"]);
    await store.set(openFileAtom, "/inbox/book.zip");
    await store.set(handleAppEvent, AppEvent.SWITCH_NEXT_SOURCE);
    expect(store.get(appModeAtom)).toBe("archive");
    expect(store.get(openingFolderPathAtom)).toBe("/inbox");
    await store.set(revealInFinderAtom);
    expect(revealItemInDir).toHaveBeenLastCalledWith(["/inbox/book.zip"]);

    await store.set(openFileAtom, first);
    expect(store.get(currentArchiveSortRowsAtom)).toBeUndefined();
    await store.set(handleAppEvent, AppEvent.SWITCH_NEXT_SOURCE);
    expect(store.get(appModeAtom)).toBe("image");
    expect(store.get(openingFolderPathAtom)).toBe(second);
    await store.set(revealInFinderAtom);
    expect(revealItemInDir).toHaveBeenLastCalledWith([second + "/01.png"]);
  });

  test("ページ準備中もリネーム操作は親フォルダや表示予定の画像を変更しない", async () => {
    const store = createStore();
    const orientation = Promise.withResolvers<"portrait">();
    vi.mocked(getImageOrientation).mockReturnValueOnce(orientation.promise);
    const opening = store.set(openFileAtom, selected);
    try {
      await vi.waitFor(() => expect(getImageOrientation).toHaveBeenCalledWith(selected));
      await store.set(handleAppEvent, AppEvent.ADD_EXCLAMATION_MARK);
      await store.set(handleAppEvent, { event: AppEvent.RENAME_SOURCE, payload: "new" });
      expect(rename).not.toHaveBeenCalled();
    } finally {
      orientation.resolve("portrait");
      await opening;
    }
    expect(store.get(openingFolderPathAtom)).toBe(first);
    expect(store.get(openingImageIndexAtom)).toBe(1);
    expect(store.get(viewingImageAtom)).toEqual({ type: "single", source: selected });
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
