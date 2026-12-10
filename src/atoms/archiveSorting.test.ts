import { createStore } from "jotai";
import {
  archiveSortConfigAtom,
  archiveSortErrorAtom,
  archiveSortListVisibleAtom,
  setArchiveSortDestinationAtom,
  setArchiveSortErrorAtom,
} from "./archiveSorting";

let store: ReturnType<typeof createStore>;
const data = new Map<string, string>();
const setItem = vi.fn((key: string, value: string) => data.set(key, value));

beforeEach(() => {
  data.clear();
  setItem.mockClear();
  vi.stubGlobal("window", {
    localStorage: {
      getItem: (key: string) => data.get(key) ?? null,
      setItem,
    },
  });
  store = createStore();
});

afterEach(() => vi.unstubAllGlobals());

test("振り分けのエラーは直近の発生から5秒で消える", () => {
  vi.useFakeTimers();
  try {
    expect(store.get(archiveSortErrorAtom)).toBeUndefined();
    store.set(setArchiveSortErrorAtom, "移動できなかった。");
    vi.advanceTimersByTime(4_000);
    store.set(setArchiveSortErrorAtom, "移動できなかった。");

    vi.advanceTimersByTime(4_999);
    expect(store.get(archiveSortErrorAtom)).toBe("移動できなかった。");
    vi.advanceTimersByTime(1);
    expect(store.get(archiveSortErrorAtom)).toBeUndefined();
  } finally {
    vi.useRealTimers();
  }
});

test("振り分け先一覧の表示と非表示を次回起動時に復元する", () => {
  expect(store.get(archiveSortListVisibleAtom)).toBe(false);
  store.set(archiveSortListVisibleAtom, true);
  expect(createStore().get(archiveSortListVisibleAtom)).toBe(true);
  store.set(archiveSortListVisibleAtom, false);
  expect(createStore().get(archiveSortListVisibleAtom)).toBe(false);
});

test("同じキーにフォルダごとの移動先を保存し、設定を読み直せる", () => {
  expect(store.get(archiveSortConfigAtom)).toEqual({});
  store.set(setArchiveSortDestinationAtom, "/books", "1", "/sorted/first");
  store.set(setArchiveSortDestinationAtom, "/books", "9", "/sorted/last");
  store.set(setArchiveSortDestinationAtom, "/comics", "1", "/sorted/other");

  expect(createStore().get(archiveSortConfigAtom)).toEqual({
    "/books": { "1": "/sorted/first", "9": "/sorted/last" },
    "/comics": { "1": "/sorted/other" },
  });

  store.set(setArchiveSortDestinationAtom, "/books", "1", undefined);
  expect(createStore().get(archiveSortConfigAtom)["/books"]).toEqual({ "9": "/sorted/last" });
  store.set(setArchiveSortDestinationAtom, "/books", "9", undefined);
  expect(createStore().get(archiveSortConfigAtom)).toEqual({
    "/comics": { "1": "/sorted/other" },
  });
});

test("永続化に失敗したときは保存済みの設定を維持する", () => {
  store.set(setArchiveSortDestinationAtom, "/books", "1", "/first");
  setItem.mockImplementationOnce(() => {
    throw new Error("保存失敗");
  });

  expect(() => store.set(setArchiveSortDestinationAtom, "/books", "1", "/second")).toThrow(
    "保存失敗",
  );
  expect(store.get(archiveSortConfigAtom)["/books"]?.["1"]).toBe("/first");
  expect(createStore().get(archiveSortConfigAtom)["/books"]?.["1"]).toBe("/first");
});
