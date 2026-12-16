import { nativeWindow } from "./testSetup";
import { createStore } from "jotai";
import { AppEvent } from "../../types/event";
import { singleOrDoubleAtom } from "../app";
import {
  viewingImageAtom,
  handleAppEvent,
  imageListAtom,
  moveIndexAtom,
  openFileAtom,
  openingImageIndexAtom,
  recentSourcePathListAtom,
} from "../source";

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

test("同じ書庫を別のストアで開いても閲覧位置を共有しない", async () => {
  const first = createStore();
  const second = createStore();
  const path = "/separate-stores.zip";
  await first.set(openFileAtom, path);
  await first.set(moveIndexAtom, { index: 2 });
  await second.set(openFileAtom, path);
  expect(second.get(openingImageIndexAtom)).toBe(0);
  await first.set(openFileAtom, path);
  expect(first.get(openingImageIndexAtom)).toBe(2);
});
