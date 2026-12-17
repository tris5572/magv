import { AppEvent } from "../types/event";
import { createStore } from "jotai";
import {
  DEFAULT_ARCHIVE_SORT_ROWS,
  archiveSortConfigAtom,
  archiveSortErrorAtom,
  archiveSortListVisibleAtom,
  setArchiveSortErrorAtom,
  setArchiveSortRowsAtom,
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

test("従来の割り当てを引き継ぎ、英字、空欄、並び順をフォルダごとに保存する", () => {
  data.set(
    "magv.archiveSorting.v1",
    JSON.stringify({
      "/books": { "1": "/sorted/first", "9": "/sorted/last" },
      "/comics": { "1": "/sorted/other" },
    }),
  );
  const books = [
    { key: "1", destination: "/sorted/first" },
    ...DEFAULT_ARCHIVE_SORT_ROWS.slice(1, -1),
    { key: "9", destination: "/sorted/last" },
  ];
  const comics = [
    { key: "1", destination: "/sorted/other" },
    ...DEFAULT_ARCHIVE_SORT_ROWS.slice(1),
  ];
  expect(store.get(archiveSortConfigAtom)).toEqual({ "/books": books, "/comics": comics });

  const rows = [books[8], {}, { key: "A", destination: "/sorted/first" }, ...books.slice(2, 8)];
  store.set(setArchiveSortRowsAtom, "/books", rows);
  expect(createStore().get(archiveSortConfigAtom)).toEqual({
    "/books": [rows[0], {}, { key: "a", destination: "/sorted/first" }, ...rows.slice(3)],
    "/comics": comics,
  });

  store.set(setArchiveSortRowsAtom, "/books", DEFAULT_ARCHIVE_SORT_ROWS);
  expect(createStore().get(archiveSortConfigAtom)).toEqual({
    "/comics": comics,
  });
  store.set(setArchiveSortRowsAtom, "/comics", DEFAULT_ARCHIVE_SORT_ROWS);
  expect(createStore().get(archiveSortConfigAtom)).toEqual({});
});

test("フォルダごとに0行、少数行、初期設定に追加した空行をそのまま復元する", () => {
  const config = {
    "/empty": [],
    "/short": [{ key: "1" }],
    "/more": [...DEFAULT_ARCHIVE_SORT_ROWS, {}],
  };
  for (const [folder, rows] of Object.entries(config)) {
    store.set(setArchiveSortRowsAtom, folder, rows);
  }
  expect(createStore().get(archiveSortConfigAtom)).toEqual(config);
});

test("初期キーに割り当てた操作を復元し、許可していない操作は読み込まない", () => {
  const rows = [
    { key: "1", action: AppEvent.ADD_EXCLAMATION_MARK },
    ...DEFAULT_ARCHIVE_SORT_ROWS.slice(1),
  ];
  store.set(setArchiveSortRowsAtom, "/books", rows);
  expect(createStore().get(archiveSortConfigAtom)["/books"]).toEqual(rows);

  data.set(
    "magv.archiveSorting.v2",
    JSON.stringify({
      "/books": [
        { action: "toString" },
        { action: AppEvent.RENAME_SOURCE },
        { action: AppEvent.SEARCH_FILE_NAME, destination: "/other" },
      ],
    }),
  );
  expect(createStore().get(archiveSortConfigAtom)["/books"]).toEqual([
    {},
    {},
    { action: AppEvent.SEARCH_FILE_NAME },
  ]);
});

test("永続化に失敗したときは保存済みの設定を維持する", () => {
  const rows = [{ key: "a", destination: "/first" }, ...DEFAULT_ARCHIVE_SORT_ROWS.slice(1)];
  store.set(setArchiveSortRowsAtom, "/books", rows);
  setItem.mockImplementationOnce(() => {
    throw new Error("保存失敗");
  });

  expect(() => store.set(setArchiveSortRowsAtom, "/books", [...rows].reverse())).toThrow(
    "保存失敗",
  );
  expect(store.get(archiveSortConfigAtom)["/books"]).toEqual(rows);
  expect(createStore().get(archiveSortConfigAtom)["/books"]).toEqual(rows);
});

test("既存の単独キーと修飾キーの組み合わせを区別し、予約済みキーは割り当てない", () => {
  data.set(
    "magv.archiveSorting.v2",
    JSON.stringify({
      "/books": [{ key: "a", destination: "/bare" }, { key: "9" }],
    }),
  );
  const saved = store.get(archiveSortConfigAtom)["/books"];
  expect(saved?.slice(0, 2)).toEqual([{ key: "a", destination: "/bare" }, { key: "9" }]);

  store.set(setArchiveSortRowsAtom, "/books", [
    ...(saved?.slice(0, 2) ?? []),
    { key: "Shift+Ctrl+A", destination: "/modified" },
    { key: "ctrl+shift+a", destination: "/duplicate" },
    { key: "0" },
    { key: "alt+0", destination: "/zero" },
    { key: "meta+w" },
    { key: "ctrl+ctrl+a" },
  ]);
  expect(createStore().get(archiveSortConfigAtom)["/books"]).toEqual([
    { key: "a", destination: "/bare" },
    { key: "9" },
    { key: "ctrl+shift+a", destination: "/modified" },
    { destination: "/duplicate" },
    {},
    { key: "alt+0", destination: "/zero" },
    {},
    {},
  ]);
});
