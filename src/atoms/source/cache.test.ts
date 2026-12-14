import { nativeWindow, makeImages } from "./testSetup";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { createStore } from "jotai";
import { type ImageData } from "../../types/data";
import { extractArchiveImages } from "../../utils/archive";
import { readArchiveIdentity } from "../../utils/archiveMove";
import { getFileList } from "../../utils/files";
import { logMessageAtom } from "../log";
import {
  imageListAtom,
  openFileAtom,
  recentSourcePathListAtom,
  revealInFinderAtom,
} from "../source";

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

test("キャッシュはストア間で共有しない", async () => {
  await createStore().set(openFileAtom, "/book.zip");
  await createStore().set(openFileAtom, "/book.zip");
  expect(extractArchiveImages).toHaveBeenCalledTimes(2);
});
