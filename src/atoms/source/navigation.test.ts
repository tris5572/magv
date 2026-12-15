import { nativeWindow } from "./testSetup";
import { exists } from "../../api/filesystem";
import { createStore } from "jotai";
import { AppEvent } from "../../types/event";
import { extractArchiveImages } from "../../utils/archive";
import { getFileList } from "../../utils/files";
import { cursorHideRequestAtom, isCursorVisibleAtom, singleOrDoubleAtom } from "../app";
import {
  viewingImageAtom,
  handleAppEvent,
  openFileAtom,
  recentSourcePathListAtom,
} from "../source";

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

test("ランダム移動の存在確認中に別の書庫を開いたら移動しない", async () => {
  const store = createStore();
  vi.mocked(getFileList).mockResolvedValueOnce(["/a.zip", "/b.zip"]);
  await store.set(openFileAtom, "/a.zip");
  const checking = Promise.withResolvers<boolean>();
  vi.mocked(exists).mockReturnValueOnce(checking.promise);
  const random = store.set(handleAppEvent, AppEvent.SWITCH_RANDOM_SOURCE);
  expect(exists).toHaveBeenCalledWith("/b.zip");
  await store.set(openFileAtom, "/new.zip");
  checking.resolve(true);
  await random;
  expect(store.get(recentSourcePathListAtom)).toEqual(["/new.zip", "/a.zip"]);
});
