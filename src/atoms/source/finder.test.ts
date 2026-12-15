import { nativeWindow } from "./testSetup";
import { revealItemInDir } from "../../api/opener";
import { createStore } from "jotai";
import { dirFromPath, getFileList, getPathKind, parentDirPath } from "../../utils/files";
import { getImageOrientation } from "../../utils/utils";
import { singleOrDoubleAtom } from "../app";
import { logMessageAtom } from "../log";
import {
  viewingImageAtom,
  canRevealInFinderAtom,
  moveIndexAtom,
  openFileAtom,
  revealInFinderAtom,
} from "../source";

test("Finder では表示中の単体画像または見開きの2枚を選択する", async () => {
  const store = createStore();
  expect(store.get(canRevealInFinderAtom)).toBe(false);
  await store.set(revealInFinderAtom);
  expect(revealItemInDir).not.toHaveBeenCalled();

  vi.mocked(getPathKind).mockResolvedValue("directory");
  vi.mocked(dirFromPath).mockResolvedValue("/book");
  vi.mocked(parentDirPath).mockResolvedValue(undefined);
  vi.mocked(getFileList).mockResolvedValue(["/book/001.png", "/book/002.png", "/book/003.png"]);
  store.set(singleOrDoubleAtom, "single");
  await store.set(openFileAtom, "/book");
  expect(store.get(canRevealInFinderAtom)).toBe(true);
  await store.set(revealInFinderAtom);
  expect(revealItemInDir).toHaveBeenLastCalledWith(["/book/001.png"]);

  store.set(singleOrDoubleAtom, "double");
  await store.set(moveIndexAtom, { index: 1 });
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

test("Finder で開けなかった理由をログに表示する", async () => {
  const store = createStore();
  await store.set(openFileAtom, "/book.zip");
  vi.mocked(revealItemInDir).mockRejectedValueOnce("ファイルが見つからない");
  await store.set(revealInFinderAtom);
  expect(store.get(logMessageAtom)).toBe("Finderで開けなかった: ファイルが見つからない\n");
});
