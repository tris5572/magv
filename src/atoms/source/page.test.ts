import { makeImages } from "./testSetup";
import { createStore } from "jotai";
import { AppViewMode } from "../../types/app";
import { AppEvent } from "../../types/event";
import { extractArchiveImages } from "../../utils/archive";
import { getImageOrientation } from "../../utils/utils";
import {
  appViewMode,
  isCursorVisibleAtom,
  isSlideshowRunningAtom,
  singleOrDoubleAtom,
  slideshowCountAtom,
  slideshowIntervalIdAtom,
} from "../app";
import { handleEventAtom } from "../event";
import {
  canMoveNextAtom,
  canMovePrevAtom,
  viewingImageAtom,
  handleAppEvent,
  moveIndexAtom,
  openFileAtom,
  openingImageIndexAtom,
} from "../source";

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

test("現在のページの表示設定を更新してもカーソルの表示を維持する", async () => {
  const store = createStore();
  await store.set(openFileAtom, "/display-mode.zip");
  store.set(isCursorVisibleAtom, true);
  store.set(singleOrDoubleAtom, "single");

  await store.set(handleAppEvent, AppEvent.UPDATE_PAGE);

  expect(store.get(viewingImageAtom)?.type).toBe("single");
  expect(store.get(isCursorVisibleAtom)).toBe(true);
});

test("同じ書庫で先に要求したページが遅れても画像とカーソルを戻さない", async () => {
  const store = createStore();
  store.set(singleOrDoubleAtom, "single");
  await store.set(openFileAtom, "/book.zip");
  const slow = Promise.withResolvers<"portrait">();
  vi.mocked(getImageOrientation).mockReturnValueOnce(slow.promise);
  const pending = store.set(moveIndexAtom, { index: 1 });
  await store.set(moveIndexAtom, { index: 2 });
  const latest = store.get(viewingImageAtom);
  store.set(isCursorVisibleAtom, true);
  slow.resolve("portrait");
  await pending;
  expect(store.get(openingImageIndexAtom)).toBe(2);
  expect(store.get(viewingImageAtom)).toBe(latest);
  expect(store.get(isCursorVisibleAtom)).toBe(true);
});

test.each([AppEvent.MOVE_PREV_PAGE, AppEvent.MOVE_LAST_PAGE])(
  "%s の見開き判定中に別の書庫を開いたら移動しない",
  async (event) => {
    const store = createStore();
    vi.mocked(extractArchiveImages).mockResolvedValueOnce(makeImages(["1", "2", "3", "4", "5"]));
    await store.set(openFileAtom, "/a.zip");
    if (event === AppEvent.MOVE_PREV_PAGE) await store.set(moveIndexAtom, { index: 4 });
    const slow = Promise.withResolvers<"portrait">();
    vi.mocked(getImageOrientation).mockReturnValueOnce(slow.promise);
    const pending = store.set(handleAppEvent, event);
    vi.mocked(extractArchiveImages).mockResolvedValueOnce(makeImages(["a", "b", "c", "d", "e"]));
    await store.set(openFileAtom, "/b.zip");
    const page = store.get(viewingImageAtom);
    slow.resolve("portrait");
    await pending;
    expect(store.get(openingImageIndexAtom)).toBe(0);
    expect(store.get(viewingImageAtom)).toBe(page);
  },
);

test("同じ位置の単ページ表示に切り替えた後に古い見開き要求を反映しない", async () => {
  const store = createStore();
  store.set(singleOrDoubleAtom, "single");
  await store.set(openFileAtom, "/mode.zip");
  store.set(singleOrDoubleAtom, "double");
  const slow = Promise.withResolvers<"portrait">();
  vi.mocked(getImageOrientation).mockReturnValueOnce(slow.promise);
  const pending = store.set(handleAppEvent, AppEvent.UPDATE_PAGE);
  store.set(singleOrDoubleAtom, "single");
  await store.set(handleAppEvent, AppEvent.UPDATE_PAGE);
  slow.resolve("portrait");
  await pending;
  expect(store.get(viewingImageAtom)?.type).toBe("single");
});
