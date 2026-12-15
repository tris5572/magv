import { nativeWindow } from "./testSetup";
import { rename } from "../../api/filesystem";
import { revealItemInDir } from "../../api/opener";
import { createStore } from "jotai";
import { AppEvent } from "../../types/event";
import { extractArchiveImages } from "../../utils/archive";
import { readArchiveIdentity } from "../../api/archive";
import {
  createExclamationAddedPath,
  getFileList,
  createRenamedPathToExcludeExtensionName,
} from "../../utils/files";
import {
  handleAppEvent,
  moveIndexAtom,
  openFileAtom,
  openingImageIndexAtom,
  recentSourcePathListAtom,
  revealInFinderAtom,
} from "../source";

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

test("リネームの完了前に名前変更を重ねても二重に実行しない", async () => {
  const store = createStore();
  await store.set(openFileAtom, "/a.zip");
  const renaming = Promise.withResolvers<void>();
  vi.mocked(createExclamationAddedPath).mockResolvedValue("/!a.zip");
  vi.mocked(rename).mockReturnValueOnce(renaming.promise);
  const pending = store.set(handleAppEvent, AppEvent.ADD_EXCLAMATION_MARK);
  await store.set(handleAppEvent, AppEvent.ADD_EXCLAMATION_MARK);
  renaming.resolve();
  await pending;
  expect(rename).toHaveBeenCalledExactlyOnceWith("/a.zip", "/!a.zip");
});

test.each(["成功", "失敗"])(
  "リネーム後に旧パスの一覧取得が%sしても古いパスを復元しない",
  async (result) => {
    const store = createStore();
    await store.set(openFileAtom, "/a.zip");
    const renaming = Promise.withResolvers<void>();
    vi.mocked(createExclamationAddedPath).mockResolvedValue("/!a.zip");
    vi.mocked(rename).mockReturnValueOnce(renaming.promise);
    const pending = store.set(handleAppEvent, AppEvent.ADD_EXCLAMATION_MARK);
    const files = Promise.withResolvers<string[]>();
    vi.mocked(getFileList).mockReturnValueOnce(files.promise);
    const reopening = store.set(openFileAtom, "/a.zip");
    await vi.waitFor(() => expect(getFileList).toHaveBeenCalledTimes(2));
    renaming.resolve();
    await pending;
    if (result === "成功") files.resolve(["/a.zip"]);
    else files.reject(new Error("旧パスがない"));
    await reopening;
    expect(store.get(recentSourcePathListAtom)).toEqual(["/!a.zip"]);
    await store.set(revealInFinderAtom);
    expect(revealItemInDir).toHaveBeenCalledWith(["/!a.zip"]);
  },
);
