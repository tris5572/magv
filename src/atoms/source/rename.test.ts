import { nativeWindow } from "./testSetup";
import { rename } from "@tauri-apps/plugin-fs";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { createStore } from "jotai";
import { AppEvent } from "../../types/event";
import { extractArchiveImages } from "../../utils/archive";
import { readArchiveIdentity } from "../../utils/archiveMove";
import {
  createExclamationAddedPath,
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
